import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export type RecordWithId = Record<string, unknown> & { id: string };

type StoreData = {
  business: Record<string, unknown>;
  brand: Record<string, unknown>;
  missions: RecordWithId[];
  content: RecordWithId[];
  calendar: RecordWithId[];
  campaigns: RecordWithId[];
  analytics: RecordWithId[];
  reports: RecordWithId[];
  approvals: RecordWithId[];
};

const dataDir = path.resolve("data");
const dataFile = path.join(dataDir, "forge-ai.json");

const emptyData = (): StoreData => ({
  business: {},
  brand: {},
  missions: [],
  content: [],
  calendar: [],
  campaigns: [],
  analytics: [],
  reports: [],
  approvals: [],
});

let data: StoreData = emptyData();
let ready: Promise<void> | null = null;

async function load(): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  try {
    const raw = await readFile(dataFile, "utf8");
    data = { ...emptyData(), ...(JSON.parse(raw) as Partial<StoreData>) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new Error("FORGE AI persisted data is invalid or unreadable.", { cause: error });
    }
    await persist();
  }
}

async function persist(): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  const tempFile = `${dataFile}.${randomUUID()}.tmp`;
  await writeFile(tempFile, JSON.stringify(data, null, 2), "utf8");
  try {
    await rename(tempFile, dataFile);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
    await unlink(dataFile).catch((unlinkError) => {
      if ((unlinkError as NodeJS.ErrnoException).code !== "ENOENT") throw unlinkError;
    });
    await rename(tempFile, dataFile);
  }
}

async function ensureLoaded(): Promise<void> {
  ready ??= load();
  await ready;
}

export async function getBusiness() {
  await ensureLoaded();
  return data.business;
}

export async function saveBusiness(value: Record<string, unknown>) {
  await ensureLoaded();
  data.business = { ...data.business, ...value, updatedAt: new Date().toISOString() };
  await persist();
  return data.business;
}

export async function getBrand() {
  await ensureLoaded();
  return data.brand;
}

export async function saveBrand(value: Record<string, unknown>) {
  await ensureLoaded();
  data.brand = { ...data.brand, ...value, updatedAt: new Date().toISOString() };
  await persist();
  return data.brand;
}

export async function list(key: "missions" | "content" | "calendar" | "campaigns" | "analytics" | "reports" | "approvals") {
  await ensureLoaded();
  return data[key];
}

export async function getById(key: "missions" | "content" | "calendar" | "campaigns" | "analytics" | "reports" | "approvals", id: string) {
  await ensureLoaded();
  return data[key].find((item) => item.id === id);
}

export async function create(key: "missions" | "content" | "calendar" | "campaigns" | "analytics" | "reports" | "approvals", value: Record<string, unknown>) {
  await ensureLoaded();
  const item: RecordWithId = { id: String(value.id || randomUUID()), ...value, createdAt: String(value.createdAt || new Date().toISOString()), updatedAt: new Date().toISOString() };
  data[key].unshift(item);
  await persist();
  return item;
}

export async function update(key: "missions" | "content" | "calendar" | "campaigns" | "analytics" | "reports" | "approvals", id: string, value: Record<string, unknown>) {
  await ensureLoaded();
  const index = data[key].findIndex((item) => item.id === id);
  if (index < 0) return undefined;
  data[key][index] = { ...data[key][index], ...value, id, updatedAt: new Date().toISOString() };
  await persist();
  return data[key][index];
}

export async function remove(key: "missions" | "content" | "calendar" | "campaigns" | "analytics" | "reports" | "approvals", id: string) {
  await ensureLoaded();
  const before = data[key].length;
  data[key] = data[key].filter((item) => item.id !== id);
  if (data[key].length === before) return false;
  await persist();
  return true;
}
