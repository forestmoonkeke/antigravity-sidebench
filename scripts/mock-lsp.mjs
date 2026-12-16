/**
 * Minimal stdio Language Server used by scripts/test.mjs.
 *
 * It implements just enough of the LSP protocol to exercise the server-side
 * bridge: lifecycle, buffer sync, document symbols, definition, references,
 * hover and published diagnostics.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const docs = new Map();
let buffer = Buffer.alloc(0);

function send(message) {
  const body = Buffer.from(JSON.stringify(message), 'utf8');
  const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii');
  process.stdout.write(Buffer.concat([header, body]));
}

function reply(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

function publishDiagnostics(uri, text) {
  const diagnostics = [];
  if (text.includes('ERR_TOKEN')) {
    const lines = text.split(/\r?\n/);
    const index = Math.max(0, lines.findIndex((line) => line.includes('ERR_TOKEN')));
    diagnostics.push({
      range: { start: { line: index, character: 0 }, end: { line: index, character: 9 } },
      severity: 1,
      source: 'mock-lsp',
      code: 'MOCK_ERR',
      message: 'mock error token',
    });
  }
  if (text.includes('WARN_TOKEN')) {
    diagnostics.push({
      range: { start: { line: 0, character: 0 }, end: { line: 0, character: 4 } },
      severity: 2,
      source: 'mock-lsp',
      message: 'mock warning token',
    });
  }
  send({
    jsonrpc: '2.0',
    method: 'textDocument/publishDiagnostics',
    params: { uri, diagnostics },
  });
}

function parseSymbols(text) {
  const out = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fn = /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/.exec(line);
    const cls = /^(?:export\s+)?class\s+([A-Za-z_$][\w$]*)/.exec(line);
    const match = fn || cls;
    if (!match) continue;
    const name = match[1];
    const col = Math.max(0, line.indexOf(name));
    out.push({
      name,
      kind: fn ? 12 : 5,
      range: { start: { line: i, character: 0 }, end: { line: i, character: line.length } },
      selectionRange: {
        start: { line: i, character: col },
        end: { line: i, character: col + name.length },
      },
      children: [],
    });
  }
  return out;
}

function handle(message) {
  const id = message.id;
  const method = message.method;
  const params = message.params || {};

  if (method === 'initialize') {
    reply(id, {
      capabilities: {
        textDocumentSync: 1,
        documentSymbolProvider: true,
        definitionProvider: true,
        referencesProvider: true,
        hoverProvider: true,
      },
    });
    return;
  }
  if (method === 'initialized') return;
  if (method === 'textDocument/didOpen') {
    const doc = params.textDocument;
    docs.set(doc.uri, doc.text);
    publishDiagnostics(doc.uri, doc.text);
    return;
  }
  if (method === 'textDocument/didChange') {
    const uri = params.textDocument.uri;
    const text = params.contentChanges?.[0]?.text ?? '';
    docs.set(uri, text);
    publishDiagnostics(uri, text);
    return;
  }
  if (method === 'textDocument/didSave') {
    if (typeof params.text === 'string') docs.set(params.textDocument.uri, params.text);
    return;
  }
  if (method === 'textDocument/didClose') {
    const uri = params.textDocument.uri;
    docs.delete(uri);
    publishDiagnostics(uri, '');
    return;
  }
  if (method === 'textDocument/documentSymbol') {
    const uri = params.textDocument.uri;
    reply(id, parseSymbols(docs.get(uri) || ''));
    return;
  }
  if (method === 'textDocument/definition') {
    const from = fileURLToPath(params.textDocument.uri);
    const target = path.join(path.dirname(from), 'other.ts');
    reply(id, {
      uri: pathToFileURL(target).href,
      range: { start: { line: 0, character: 0 }, end: { line: 0, character: 8 } },
    });
    return;
  }
  if (method === 'textDocument/references') {
    const uri = params.textDocument.uri;
    const from = fileURLToPath(uri);
    const target = pathToFileURL(path.join(path.dirname(from), 'other.ts')).href;
    reply(id, [
      { uri, range: { start: { line: 0, character: 0 }, end: { line: 0, character: 5 } } },
      { uri: target, range: { start: { line: 0, character: 0 }, end: { line: 0, character: 5 } } },
    ]);
    return;
  }
  if (method === 'textDocument/hover') {
    const uri = params.textDocument.uri;
    const text = docs.get(uri) || '';
    const value = `len=${text.length} dirty=${text.includes('DIRTY_MARKER') ? 'yes' : 'no'}`;
    reply(id, { contents: { kind: 'markdown', value } });
    return;
  }
  if (id !== undefined && method) reply(id, null);
}

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
  while (true) {
    const headerEnd = buffer.indexOf('\r\n\r\n');
    if (headerEnd === -1) break;
    const header = buffer.slice(0, headerEnd).toString('ascii');
    const match = /content-length:\s*(\d+)/i.exec(header);
    if (!match) {
      buffer = buffer.slice(headerEnd + 4);
      continue;
    }
    const length = Number(match[1]);
    const total = headerEnd + 4 + length;
    if (buffer.length < total) break;
    const body = buffer.slice(headerEnd + 4, total).toString('utf8');
    buffer = buffer.slice(total);
    try {
      handle(JSON.parse(body));
    } catch (error) {
      process.stderr.write(`mock-lsp parse error: ${error?.message || error}\n`);
    }
  }
});
