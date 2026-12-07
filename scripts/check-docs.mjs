/**
 * @file check-docs.mjs
 * @brief Validates repository Markdown links, section anchors, `.env.example` coverage, and `package.json` npm script references.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', 'docs/html']);

/**
 * Collects all Markdown files in the repository excluding build/vendor output directories.
 * @param {string} dir Current directory to walk.
 * @returns {string[]} Sorted array of absolute Markdown file paths.
 */
function collectMarkdownFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(ROOT_DIR, fullPath).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      if (IGNORE_DIRS.has(entry.name) || IGNORE_DIRS.has(relPath)) continue;
      results.push(...collectMarkdownFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

/**
 * Removes fenced code blocks from Markdown text while preserving line structure for accurate scanning.
 * @param {string} content Raw Markdown file contents.
 * @returns {string} Markdown contents without fenced code blocks.
 */
function stripFencedCodeBlocks(content) {
  return content.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, '');
}

/**
 * Generates GitHub-style heading anchor slugs from Markdown headings in a document.
 * @param {string} content Raw Markdown file contents.
 * @returns {Set<string>} Set of heading anchor slugs present in the file.
 */
function extractHeadingSlugs(content) {
  const stripped = stripFencedCodeBlocks(content);
  const slugs = new Set();
  const counts = new Map();

  for (const line of stripped.split(/\r?\n/)) {
    const match = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
    if (!match) continue;
    const rawHeading = match[1].replace(/`([^`]*)`/g, '$1').trim();
    const base = rawHeading
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/\s+/g, '-');
    if (!base) continue;
    const prevCount = counts.get(base) || 0;
    counts.set(base, prevCount + 1);
    slugs.add(prevCount === 0 ? base : `${base}-${prevCount}`);
  }
  return slugs;
}

/**
 * Validates internal Markdown links and section anchors across all Markdown documents.
 * @param {string[]} mdFiles List of Markdown files to validate.
 * @returns {string[]} List of validation error descriptions.
 */
function validateMarkdownLinks(mdFiles) {
  const errors = [];
  const headingCache = new Map();

  const getSlugs = (filePath) => {
    if (!headingCache.has(filePath)) {
      headingCache.set(filePath, extractHeadingSlugs(fs.readFileSync(filePath, 'utf8')));
    }
    return headingCache.get(filePath);
  };

  for (const mdFile of mdFiles) {
    const raw = fs.readFileSync(mdFile, 'utf8');
    const clean = stripFencedCodeBlocks(raw).replace(/`[^`\n]+`/g, '');
    const relSource = path.relative(ROOT_DIR, mdFile);
    const linkRe = /(?<!!)\[[^\]]+\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

    let match;
    while ((match = linkRe.exec(clean)) !== null) {
      const target = match[1];
      if (
        target.startsWith('http://') ||
        target.startsWith('https://') ||
        target.startsWith('mailto:')
      ) {
        continue;
      }

      const [filePart, anchorPart] = target.split('#');
      const resolvedFile = filePart
        ? path.resolve(path.dirname(mdFile), filePart)
        : path.resolve(mdFile);

      if (!fs.existsSync(resolvedFile)) {
        errors.push(`Broken link in ${relSource}: target "${target}" does not exist.`);
        continue;
      }

      if (anchorPart && fs.statSync(resolvedFile).isFile() && resolvedFile.endsWith('.md')) {
        const slugs = getSlugs(resolvedFile);
        if (!slugs.has(anchorPart.toLowerCase())) {
          errors.push(
            `Broken anchor in ${relSource}: "#${anchorPart}" not found in ${path.relative(ROOT_DIR, resolvedFile)}.`
          );
        }
      }
    }
  }
  return errors;
}

/**
 * Validates that every variable in `.env.example` is documented in both `README.md` and `docs/DEPLOY.md`,
 * and that every `npm run <script>` mentioned across Markdown files exists in `package.json`.
 * @param {string[]} mdFiles List of Markdown files to inspect.
 * @returns {string[]} List of consistency error descriptions.
 */
function validateEnvAndScripts(mdFiles) {
  const errors = [];
  const envPath = path.join(ROOT_DIR, '.env.example');
  const pkgPath = path.join(ROOT_DIR, 'package.json');

  const envVars = fs
    .readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => line.split('=')[0].trim());

  const requiredEnvDocs = ['README.md', 'docs/DEPLOY.md'];
  for (const relDoc of requiredEnvDocs) {
    const docText = fs.readFileSync(path.join(ROOT_DIR, relDoc), 'utf8');
    for (const varName of envVars) {
      if (!docText.includes(varName)) {
        errors.push(`Environment variable "${varName}" from .env.example missing in ${relDoc}.`);
      }
    }
  }

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const definedScripts = new Set(Object.keys(pkg.scripts || {}));
  const scriptRe = /\bnpm run ([a-zA-Z0-9:_-]+)/g;

  for (const mdFile of mdFiles) {
    const content = fs.readFileSync(mdFile, 'utf8');
    const relSource = path.relative(ROOT_DIR, mdFile);
    let match;
    while ((match = scriptRe.exec(content)) !== null) {
      const scriptName = match[1];
      if (!definedScripts.has(scriptName)) {
        errors.push(
          `Unknown npm script "npm run ${scriptName}" referenced in ${relSource} (missing in package.json).`
        );
      }
    }
  }

  return errors;
}

const markdownFiles = collectMarkdownFiles(ROOT_DIR);
const allErrors = [
  ...validateMarkdownLinks(markdownFiles),
  ...validateEnvAndScripts(markdownFiles),
];

if (allErrors.length > 0) {
  console.error('Documentation consistency check failed:');
  for (const err of allErrors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `Documentation check passed: verified ${markdownFiles.length} Markdown files, .env.example sync, and npm script references.`
);
