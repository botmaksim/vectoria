/**
 * @file doxygen-filter.mjs
 * @brief Doxygen input filter translating TypeScript (.ts, .d.ts) and Svelte (.svelte) files into Doxygen-compatible JavaScript/Java declarations.
 * @details Uses the TypeScript compiler AST so Doxygen enforces @file, @brief, @param, @return, and @throws checks strictly without choking on TypeScript syntax or Svelte markup/CSS.
 */

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

/**
 * Extracts raw script content from a Svelte SFC while preserving approximate line alignment.
 * @param {string} source Raw `.svelte` file content.
 * @returns {string} Extracted JavaScript/TypeScript script code.
 */
function extractSvelteScript(source) {
  const chunks = [];
  const scriptRe = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let lastIndex = 0;
  let match;

  while ((match = scriptRe.exec(source)) !== null) {
    const before = source.slice(lastIndex, match.index);
    const newlineCount = (before.match(/\n/g) || []).length;
    chunks.push('\n'.repeat(newlineCount));
    // Neutralize Svelte reactive labels (`$: ...`) so TS parses cleanly as normal statements.
    const body = match[1].replace(/^\s*\$:\s*/gm, '/* reactive */ ');
    chunks.push(body);
    lastIndex = match.index + match[0].length;
  }

  return chunks.join('');
}

/**
 * Extracts all leading JSDoc (`/** ... *\/`) comments before an AST node, excluding `@file` headers.
 * @param {string} text Source text.
 * @param {number} pos AST node start pos (including trivia).
 * @returns {string} Concatenated JSDoc blocks without `@file`.
 */
function getLeadingJsDoc(text, pos) {
  const ranges = ts.getLeadingCommentRanges(text, pos) || [];
  const docs = [];
  for (const r of ranges) {
    const raw = text.slice(r.pos, r.end);
    if (raw.startsWith('/**') && !/@file\b/.test(raw)) {
      docs.push(raw);
    }
  }
  return docs.join('\n');
}

/**
 * Collects the `@file` Doxygen header comment if present anywhere near the top of the file.
 * @param {string} text Source text.
 * @returns {string} First matching `@file` JSDoc block or empty string.
 */
function extractFileHeader(text) {
  const commentRe = /\/\*\*[\s\S]*?\*\//g;
  let match;
  while ((match = commentRe.exec(text)) !== null) {
    if (/@file\b/.test(match[0])) {
      return match[0];
    }
  }
  return '';
}

/**
 * Converts a TypeScript parameter list into clean identifier parameter names for Doxygen.
 * @param {ts.NodeArray<ts.ParameterDeclaration>} params Parameter AST nodes.
 * @returns {string} Comma-separated parameter list.
 */
function formatParams(params) {
  return params
    .map((p, idx) => {
      if (ts.isIdentifier(p.name)) {
        return p.name.text;
      }
      if (ts.isObjectBindingPattern(p.name)) {
        return `options${idx === 0 ? '' : idx}`;
      }
      if (ts.isArrayBindingPattern(p.name)) {
        return `tuple${idx === 0 ? '' : idx}`;
      }
      return `arg${idx}`;
    })
    .join(', ');
}

/**
 * Resolves a property or method name string from an AST PropertyName node.
 * @param {ts.PropertyName | undefined} nameNode AST node for member name.
 * @returns {string} Sanitized identifier or empty string.
 */
function getMemberName(nameNode) {
  if (!nameNode) return '';
  if (ts.isIdentifier(nameNode)) {
    return nameNode.text;
  }
  if (ts.isStringLiteral(nameNode) || ts.isNumericLiteral(nameNode)) {
    return nameNode.text.replace(/[^a-zA-Z0-9_]/g, '_');
  }
  return '';
}

/**
 * Checks whether a function/method signature explicitly returns void (or Promise<void> with no @return tag).
 * @param {ts.TypeNode | undefined} returnType Optional TypeScript return type annotation.
 * @param {string} doc Attached JSDoc string.
 * @returns {boolean} True when the declaration returns no value.
 */
function isVoidSignature(returnType, doc) {
  if (/@returns?\b/.test(doc)) {
    return false;
  }
  if (!returnType) {
    return false;
  }
  if (returnType.kind === ts.SyntaxKind.VoidKeyword) {
    return true;
  }
  if (
    ts.isTypeReferenceNode(returnType) &&
    ts.isIdentifier(returnType.typeName) &&
    returnType.typeName.text === 'Promise' &&
    returnType.typeArguments?.length === 1 &&
    returnType.typeArguments[0].kind === ts.SyntaxKind.VoidKeyword
  ) {
    return true;
  }
  return false;
}

/**
 * Checks whether a modifier list contains `export` or `static` keywords.
 * @param {readonly ts.ModifierLike[] | undefined} modifiers AST modifiers.
 * @param {ts.SyntaxKind} kind Target modifier syntax kind.
 * @returns {boolean} True when modifier is present.
 */
function hasModifier(modifiers, kind) {
  return Boolean(modifiers?.some((m) => m.kind === kind));
}

/**
 * Unwraps parenthesized/type-assertion expressions around an initializer.
 * @param {ts.Expression | undefined} expr Initializer expression.
 * @returns {ts.Expression | undefined} Underlying expression.
 */
function unwrapExpression(expr) {
  let cur = expr;
  while (
    cur &&
    (ts.isParenthesizedExpression(cur) || ts.isAsExpression(cur) || ts.isSatisfiesExpression(cur))
  ) {
    cur = cur.expression;
  }
  return cur;
}

/**
 * Emits Doxygen-compatible JavaScript declarations from a parsed TypeScript AST.
 * @param {string} code Clean TS/JS code.
 * @param {string} filePath Original source filename.
 * @param {boolean} isSvelte Whether input came from a `.svelte` file.
 * @returns {string} Transformed output written to stdout for Doxygen.
 */
function emitDeclarations(code, filePath, isSvelte) {
  const sf = ts.createSourceFile(
    filePath,
    code,
    ts.ScriptTarget.Latest,
    true,
    filePath.endsWith('.d.ts') ? ts.ScriptKind.TS : ts.ScriptKind.TS
  );
  const out = [];
  const fileHeader = extractFileHeader(code);
  if (fileHeader) {
    out.push(fileHeader);
  }

  /**
   * Processes a statement node recursively (handling top-level modules/namespaces in `.d.ts`).
   * @param {ts.Statement} stmt AST statement node.
   * @param {string} prefix Optional indentation string.
   */
  function visitStatement(stmt, prefix = '') {
    const doc = getLeadingJsDoc(code, stmt.pos);
    const modifiers = ts.canHaveModifiers(stmt) ? ts.getModifiers(stmt) : undefined;
    const isExported = hasModifier(modifiers, ts.SyntaxKind.ExportKeyword);

    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      if (doc) out.push(`${prefix}${doc}`);
      const retKw = isVoidSignature(stmt.type, doc) ? 'void' : 'function';
      out.push(`${prefix}${retKw} ${stmt.name.text}(${formatParams(stmt.parameters)}) {}`);
      return;
    }

    if (ts.isClassDeclaration(stmt) && stmt.name) {
      if (doc) out.push(`${prefix}${doc}`);
      out.push(`${prefix}class ${stmt.name.text} {`);
      for (const member of stmt.members) {
        const mDoc = getLeadingJsDoc(code, member.pos);
        const mMods = ts.canHaveModifiers(member) ? ts.getModifiers(member) : undefined;
        const vis = hasModifier(mMods, ts.SyntaxKind.PrivateKeyword) ? 'private ' : 'public ';
        const stat = hasModifier(mMods, ts.SyntaxKind.StaticKeyword) ? 'static ' : '';

        if (ts.isConstructorDeclaration(member)) {
          if (mDoc) out.push(`${prefix}  ${mDoc}`);
          out.push(`${prefix}  public ${stmt.name.text}(${formatParams(member.parameters)}) {}`);
        } else if (ts.isMethodDeclaration(member)) {
          const name = getMemberName(member.name);
          if (name) {
            if (mDoc) out.push(`${prefix}  ${mDoc}`);
            const retType = isVoidSignature(member.type, mDoc) ? 'void' : 'Object';
            out.push(
              `${prefix}  ${vis}${stat}${retType} ${name}(${formatParams(member.parameters)}) {}`
            );
          }
        } else if (ts.isGetAccessorDeclaration(member) || ts.isSetAccessorDeclaration(member)) {
          const name = getMemberName(member.name);
          if (name) {
            if (mDoc) out.push(`${prefix}  ${mDoc}`);
            const retType = ts.isSetAccessorDeclaration(member)
              ? 'void'
              : isVoidSignature(member.type, mDoc)
                ? 'void'
                : 'Object';
            out.push(
              `${prefix}  ${vis}${stat}${retType} ${name}(${formatParams(member.parameters)}) {}`
            );
          }
        } else if (ts.isPropertyDeclaration(member)) {
          const name = getMemberName(member.name);
          if (name) {
            if (mDoc) out.push(`${prefix}  ${mDoc}`);
            out.push(`${prefix}  ${vis}${stat}var ${name};`);
          }
        }
      }
      out.push(`${prefix}}`);
      return;
    }

    if (ts.isInterfaceDeclaration(stmt)) {
      if (doc) out.push(`${prefix}${doc}`);
      out.push(`${prefix}class ${stmt.name.text} {`);
      for (const member of stmt.members) {
        const mDoc = getLeadingJsDoc(code, member.pos);
        const name = getMemberName(member.name);
        if (!name) continue;
        if (ts.isMethodSignature(member)) {
          if (mDoc) out.push(`${prefix}  ${mDoc}`);
          const retType = isVoidSignature(member.type, mDoc) ? 'void' : 'Object';
          out.push(`${prefix}  public ${retType} ${name}(${formatParams(member.parameters)}) {}`);
        } else if (ts.isPropertySignature(member)) {
          if (mDoc) out.push(`${prefix}  ${mDoc}`);
          out.push(`${prefix}  public var ${name};`);
        }
      }
      out.push(`${prefix}}`);
      return;
    }

    if (ts.isTypeAliasDeclaration(stmt)) {
      if (doc) out.push(`${prefix}${doc}`);
      out.push(`${prefix}class ${stmt.name.text} {}`);
      return;
    }

    if (ts.isEnumDeclaration(stmt)) {
      if (doc) out.push(`${prefix}${doc}`);
      out.push(`${prefix}enum ${stmt.name.text} {`);
      for (const member of stmt.members) {
        const mDoc = getLeadingJsDoc(code, member.pos);
        const name = getMemberName(member.name);
        if (name) {
          if (mDoc) out.push(`${prefix}  ${mDoc}`);
          out.push(`${prefix}  ${name},`);
        }
      }
      out.push(`${prefix}};`);
      return;
    }

    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue;
        const name = decl.name.text;
        const declDoc = doc || getLeadingJsDoc(code, decl.pos);
        const init = unwrapExpression(decl.initializer);

        if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
          if (declDoc) out.push(`${prefix}${declDoc}`);
          const retKw = isVoidSignature(init.type, declDoc) ? 'void' : 'function';
          out.push(`${prefix}${retKw} ${name}(${formatParams(init.parameters)}) {}`);
        } else if (!isSvelte || isExported || declDoc) {
          // For Svelte SFCs, track exported props and documented stores while skipping transient UI state refs.
          if (declDoc) out.push(`${prefix}${declDoc}`);
          out.push(`${prefix}var ${name};`);
        }
      }
      return;
    }

    if (ts.isModuleDeclaration(stmt) && stmt.body && ts.isModuleBlock(stmt.body)) {
      const rawName = ts.isStringLiteral(stmt.name) ? stmt.name.text : stmt.name.text;
      const safeName = rawName.replace(/[^a-zA-Z0-9_]/g, '_');
      if (doc) out.push(`${prefix}${doc}`);
      out.push(`${prefix}namespace ${safeName} {`);
      for (const inner of stmt.body.statements) {
        visitStatement(inner, `${prefix}  `);
      }
      out.push(`${prefix}}`);
    }
  }

  for (const stmt of sf.statements) {
    visitStatement(stmt);
  }

  return `${out.join('\n')}\n`;
}

const inputPath = process.argv[2];
if (!inputPath) {
  process.exit(0);
}

const raw = fs.readFileSync(inputPath, 'utf8');
const ext = path.extname(inputPath).toLowerCase();
const isSvelte = ext === '.svelte';
const code = isSvelte ? extractSvelteScript(raw) : raw;

process.stdout.write(emitDeclarations(code, inputPath, isSvelte));
