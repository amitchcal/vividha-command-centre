import fs from "node:fs/promises";
import path from "node:path";

export const ensureDir = (dir: string) => fs.mkdir(dir, { recursive: true });
export const writeText = async (dir: string, name: string, content: string) => {
  await ensureDir(dir);
  await fs.writeFile(path.join(dir, name), content, "utf8");
};
export const readText = (dir: string, name: string) => fs.readFile(path.join(dir, name), "utf8");
export const exists = (file: string) => fs.access(file).then(() => true, () => false);
