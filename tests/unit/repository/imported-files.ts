import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = process.cwd();
const { options } = ts.convertCompilerOptionsFromJson(
  JSON.parse(fs.readFileSync("tsconfig.json", "utf8")).compilerOptions,
  root,
);

function importsOf(file: string) {
  const text = fs.readFileSync(file, "utf8");
  if (file.endsWith(".css"))
    return [...text.matchAll(/@import\s+["'](\.[^"']+)["']/g)].map((match) =>
      path.resolve(path.dirname(file), match[1]),
    );
  // Compiling first drops the imports that are only types: they can't change what a test does.
  const compiled = ts.transpileModule(text, {
    fileName: file,
    compilerOptions: { ...options, noEmit: false, isolatedModules: true },
  }).outputText;
  return ts.preProcessFile(compiled, true, true).importedFiles.flatMap(({ fileName: name }) => {
    if (name.endsWith(".css"))
      return name.startsWith("@/")
        ? [path.join(root, "src", name.slice(2))]
        : [path.resolve(path.dirname(file), name)];
    const found = ts.resolveModuleName(name, file, options, ts.sys).resolvedModule;
    if (!found && /^[.@]\/|^\.\.\//.test(name)) throw Error(`${file} imports ${name}, which doesn't exist.`);
    return found && !found.isExternalLibraryImport ? [found.resolvedFileName] : [];
  });
}

/** Every file of this repository that runs when the given files run, themselves included. */
export function importedFiles(entries: string[]) {
  const seen = new Set<string>();
  const pending = entries.map((entry) => path.resolve(entry));
  for (let file = pending.pop(); file; file = pending.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    pending.push(...importsOf(file));
  }
  return [...seen].map((file) => path.relative(root, file).split(path.sep).join("/")).sort();
}
