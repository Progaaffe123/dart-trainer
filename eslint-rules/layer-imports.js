import path from 'node:path';

/**
 * Pfadbewusste Schichtenregel.
 * Optionen (Pfade relativ zum Projektwurzelverzeichnis = context.cwd):
 *  - onlyInside: string        relative Imports müssen innerhalb dieses Ordners landen
 *  - allowPackages: string[]   erlaubte Pakete (inkl. Subpfade); sonst sind Pakete verboten, falls onlyInside gesetzt
 *  - forbidPackages: string[]  verbotene Pakete (inkl. Subpfade wie react/jsx-runtime)
 *  - forbidDirs: string[]      Ordner, in die relative Imports nicht auflösen dürfen
 */
const isRelative = (spec) => spec === '.' || spec === '..' || spec.startsWith('./') || spec.startsWith('../');
const packageName = (spec) => {
  const parts = spec.split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : (parts[0] ?? spec);
};
const isInside = (root, target) => {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

export default {
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: {
          onlyInside: { type: 'string' },
          allowPackages: { type: 'array', items: { type: 'string' } },
          forbidPackages: { type: 'array', items: { type: 'string' } },
          forbidDirs: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      outside: 'Import "{{spec}}" liegt außerhalb von {{root}}.',
      pkg: 'Paket "{{spec}}" ist in dieser Schicht nicht erlaubt.',
      dir: 'Import "{{spec}}" greift auf verbotene Schicht {{dir}} zu.',
    },
  },
  create(context) {
    const options = context.options[0] ?? {};
    const cwd = context.cwd;
    const resolveRoot = (p) => path.resolve(cwd, p);
    const onlyInside = options.onlyInside ? resolveRoot(options.onlyInside) : undefined;
    const allowPackages = options.allowPackages ?? [];
    const forbidPackages = options.forbidPackages ?? [];
    const forbidDirs = (options.forbidDirs ?? []).map((d) => ({ name: d, abs: resolveRoot(d) }));
    const fileDir = path.dirname(context.filename);

    const check = (node, spec) => {
      if (typeof spec !== 'string') return;
      if (isRelative(spec) || path.isAbsolute(spec)) {
        const target = path.resolve(fileDir, spec);
        if (onlyInside && !isInside(onlyInside, target)) {
          context.report({ node, messageId: 'outside', data: { spec, root: options.onlyInside } });
        }
        for (const dir of forbidDirs) {
          if (isInside(dir.abs, target)) {
            context.report({ node, messageId: 'dir', data: { spec, dir: dir.name } });
          }
        }
        return;
      }
      const name = packageName(spec.replace(/^node:/, ''));
      const forbidden = forbidPackages.includes(name) || (onlyInside !== undefined && !allowPackages.includes(name));
      if (forbidden) context.report({ node, messageId: 'pkg', data: { spec } });
    };

    return {
      ImportDeclaration: (node) => { check(node.source, node.source.value); },
      ExportAllDeclaration: (node) => { check(node.source, node.source.value); },
      ExportNamedDeclaration: (node) => { if (node.source) check(node.source, node.source.value); },
      ImportExpression: (node) => { if (node.source.type === 'Literal') check(node.source, node.source.value); },
    };
  },
};
