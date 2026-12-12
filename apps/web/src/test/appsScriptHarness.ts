/**
 * Harness de testes para backend/apps-script/Code.gs.
 *
 * Carrega o Code.gs num contexto `vm` do Node com mocks em memória dos serviços do
 * Google Apps Script (SpreadsheetApp, PropertiesService, CacheService, LockService,
 * ContentService, DriveApp, Logger, Utilities, UrlFetchApp) e um relógio controlável
 * (`Date.now()` / `new Date()` dentro do script seguem `harness.clock`).
 *
 * Uso típico:
 *   const h = createAppsScriptHarness({ sheets: { Produtos: [{ id: 'p1', nome: 'Arroz', ... }] } });
 *   const res = h.action('recordSale', { sale: {...}, items: [...] });
 *   expect(h.readSheet('Vendas')).toHaveLength(1);
 */
import { readFileSync } from 'node:fs';
import { createContext, runInContext, type Context } from 'node:vm';

export const TEST_PIN = '24681357';
export const TEST_SPREADSHEET_ID = 'test-spreadsheet-id';
export const DEFAULT_TEST_NOW = Date.parse('2026-01-15T12:00:00.000Z');

export const SCRIPT_TIME_ZONE = 'America/Sao_Paulo';

const CODE_GS_URL = new URL('../../../../backend/apps-script/Code.gs', import.meta.url);

// O Apps Script roda no fuso do manifesto (appsscript.json: America/Sao_Paulo); funções como
// addDaysIso_ usam `new Date(ano, mes, dia)` (hora local). Alinha o fuso do processo de teste
// (o Vitest isola cada arquivo de teste em seu próprio processo/worker).
(globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env.TZ =
  SCRIPT_TIME_ZONE;

type CellValue = unknown;
export type SheetRow = Record<string, unknown>;

/** Resposta JSON do doPost. Campos extras dependem da ação. */
export interface AppsScriptResponse {
  ok: boolean;
  error?: string;
  locked?: boolean;
  retryAfterSeconds?: number;
  remainingAttempts?: number;
  data?: any;
  [key: string]: any;
}

export interface SheetSchema {
  headers: string[];
  numericFields: string[];
  booleanFields: string[];
}

export interface HarnessOptions {
  /** Propriedades do script. Padrão: { APP_PIN: TEST_PIN }. Use {} para simular APP_PIN ausente. */
  scriptProperties?: Record<string, string>;
  /** Linhas iniciais (objetos) por aba. Colunas seguem SHEET_SCHEMAS (ou as chaves, se a aba não tiver schema). */
  sheets?: Record<string, SheetRow[]>;
  /** Cria todas as abas de SHEET_SCHEMAS com cabeçalho (como após setupPlanilha). Padrão: true. */
  createSchemaSheets?: boolean;
  /** Instante inicial do relógio (ms, ISO ou Date). Padrão: DEFAULT_TEST_NOW. */
  now?: number | string | Date;
  /** Mock opcional de UrlFetchApp.fetch (ex.: Gemini). */
  urlFetch?: (url: string, params: unknown) => { code: number; body: string };
}

/* ============================================================================
 * Relógio controlável
 * ============================================================================ */

export class HarnessClock {
  private current: number;

  constructor(start: number) {
    this.current = start;
  }

  now(): number {
    return this.current;
  }

  set(time: number | string | Date): void {
    this.current = toEpoch(time);
  }

  advance(ms: number): void {
    this.current += ms;
  }

  advanceSeconds(seconds: number): void {
    this.advance(seconds * 1000);
  }

  advanceMinutes(minutes: number): void {
    this.advance(minutes * 60 * 1000);
  }
}

function toEpoch(time: number | string | Date): number {
  if (typeof time === 'number') return time;
  if (time instanceof Date) return time.getTime();
  const parsed = Date.parse(time);
  if (Number.isNaN(parsed)) throw new Error(`Data inválida para o relógio do harness: ${time}`);
  return parsed;
}

/**
 * Cria um construtor Date cujo "agora" vem do relógio do harness. As instâncias são
 * Dates normais do Node (mesmo prototype), então `instanceof Date` funciona dos dois lados.
 */
function createClockedDate(clock: HarnessClock): DateConstructor {
  const HostDate = Date;
  function ClockedDate(this: unknown, ...args: unknown[]): unknown {
    if (!new.target) {
      return new HostDate(clock.now()).toString();
    }
    return Reflect.construct(HostDate, args.length > 0 ? args : [clock.now()], new.target);
  }
  ClockedDate.prototype = HostDate.prototype;
  const ctor = ClockedDate as unknown as DateConstructor & Record<string, unknown>;
  ctor.now = () => clock.now();
  ctor.parse = HostDate.parse;
  ctor.UTC = HostDate.UTC;
  return ctor;
}

/* ============================================================================
 * Planilha em memória
 * ============================================================================ */

function isEmptyCell(v: CellValue): boolean {
  return v === '' || v === null || v === undefined;
}

export class MockRange {
  constructor(
    private readonly sheet: MockSheet,
    readonly row: number,
    readonly column: number,
    readonly numRows: number,
    readonly numColumns: number
  ) {
    if (row < 1 || column < 1 || numRows < 1 || numColumns < 1) {
      throw new Error(
        `Intervalo inválido em ${sheet.getName()}: (${row}, ${column}, ${numRows}, ${numColumns})`
      );
    }
  }

  getValues(): CellValue[][] {
    const out: CellValue[][] = [];
    for (let r = 0; r < this.numRows; r++) {
      const row: CellValue[] = [];
      for (let c = 0; c < this.numColumns; c++) {
        row.push(this.sheet.readCell(this.row + r, this.column + c));
      }
      out.push(row);
    }
    return out;
  }

  getValue(): CellValue {
    return this.sheet.readCell(this.row, this.column);
  }

  setValues(values: CellValue[][]): MockRange {
    if (!Array.isArray(values) || values.length !== this.numRows) {
      throw new Error(
        `setValues: número de linhas (${Array.isArray(values) ? values.length : 'n/a'}) difere do intervalo (${this.numRows}).`
      );
    }
    values.forEach((rowValues, r) => {
      if (!Array.isArray(rowValues) || rowValues.length !== this.numColumns) {
        throw new Error(
          `setValues: número de colunas (${Array.isArray(rowValues) ? rowValues.length : 'n/a'}) difere do intervalo (${this.numColumns}).`
        );
      }
      rowValues.forEach((v, c) => this.sheet.writeCell(this.row + r, this.column + c, v));
    });
    return this;
  }

  setValue(value: CellValue): MockRange {
    this.sheet.writeCell(this.row, this.column, value);
    return this;
  }

  clearContent(): MockRange {
    for (let r = 0; r < this.numRows; r++) {
      for (let c = 0; c < this.numColumns; c++) {
        this.sheet.writeCell(this.row + r, this.column + c, '');
      }
    }
    return this;
  }

  clear(): MockRange {
    return this.clearContent();
  }

  // Formatação: sem efeito no mock, apenas encadeável
  setBackground(): MockRange {
    return this;
  }
  setFontColor(): MockRange {
    return this;
  }
  setFontWeight(): MockRange {
    return this;
  }
  setNumberFormat(): MockRange {
    return this;
  }
}

export class MockSheet {
  /** Matriz 0-based de células; linhas podem ter tamanhos diferentes. */
  private cells: CellValue[][] = [];
  frozenRows = 0;

  constructor(private readonly name: string) {}

  getName(): string {
    return this.name;
  }

  readCell(row: number, column: number): CellValue {
    const r = this.cells[row - 1];
    if (!r) return '';
    const v = r[column - 1];
    return v === undefined || v === null ? '' : v;
  }

  writeCell(row: number, column: number, value: CellValue): void {
    while (this.cells.length < row) this.cells.push([]);
    const r = this.cells[row - 1];
    while (r.length < column) r.push('');
    r[column - 1] = value === undefined || value === null ? '' : value;
  }

  getRange(row: number, column: number, numRows = 1, numColumns = 1): MockRange {
    return new MockRange(this, row, column, numRows, numColumns);
  }

  getDataRange(): MockRange {
    return new MockRange(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn()));
  }

  getLastRow(): number {
    for (let r = this.cells.length - 1; r >= 0; r--) {
      if (this.cells[r].some((v) => !isEmptyCell(v))) return r + 1;
    }
    return 0;
  }

  getLastColumn(): number {
    let last = 0;
    this.cells.forEach((row) => {
      for (let c = row.length - 1; c >= last; c--) {
        if (!isEmptyCell(row[c])) {
          last = c + 1;
          break;
        }
      }
    });
    return last;
  }

  getMaxRows(): number {
    return Math.max(1000, this.cells.length);
  }

  getMaxColumns(): number {
    return Math.max(26, ...this.cells.map((r) => r.length));
  }

  appendRow(values: CellValue[]): MockSheet {
    const target = this.getLastRow() + 1;
    values.forEach((v, c) => this.writeCell(target, c + 1, v));
    return this;
  }

  deleteRow(row: number): void {
    this.deleteRows(row, 1);
  }

  deleteRows(row: number, howMany: number): void {
    this.cells.splice(row - 1, howMany);
  }

  clear(): MockSheet {
    this.cells = [];
    return this;
  }

  clearContents(): MockSheet {
    return this.clear();
  }

  setFrozenRows(n: number): void {
    this.frozenRows = n;
  }

  /** Cópia das células até a última linha/coluna com conteúdo (inclui cabeçalho). */
  snapshotValues(): CellValue[][] {
    return this.getLastRow() === 0 ? [] : this.getDataRange().getValues();
  }
}

export class MockSpreadsheet {
  private readonly sheets = new Map<string, MockSheet>();

  constructor(private readonly id: string) {}

  getId(): string {
    return this.id;
  }

  getUrl(): string {
    return `https://docs.google.com/spreadsheets/d/${this.id}/edit`;
  }

  getName(): string {
    return 'CestaGestão (teste)';
  }

  getSheetByName(name: string): MockSheet | null {
    return this.sheets.get(name) ?? null;
  }

  getSheets(): MockSheet[] {
    return Array.from(this.sheets.values());
  }

  insertSheet(name: string): MockSheet {
    if (this.sheets.has(name)) {
      throw new Error(`Já existe uma aba chamada "${name}".`);
    }
    const sheet = new MockSheet(name);
    this.sheets.set(name, sheet);
    return sheet;
  }

  deleteSheet(sheet: MockSheet): void {
    this.sheets.delete(sheet.getName());
  }
}

/* ============================================================================
 * Demais serviços do Apps Script
 * ============================================================================ */

export class MockProperties {
  private readonly store = new Map<string, string>();

  constructor(initial: Record<string, string> = {}) {
    Object.entries(initial).forEach(([k, v]) => this.store.set(k, String(v)));
  }

  getProperty(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) as string) : null;
  }

  setProperty(key: string, value: string): MockProperties {
    this.store.set(key, String(value));
    return this;
  }

  deleteProperty(key: string): MockProperties {
    this.store.delete(key);
    return this;
  }

  getProperties(): Record<string, string> {
    return Object.fromEntries(this.store);
  }

  setProperties(props: Record<string, string>, deleteAllOthers = false): MockProperties {
    if (deleteAllOthers) this.store.clear();
    Object.entries(props).forEach(([k, v]) => this.store.set(k, String(v)));
    return this;
  }

  getKeys(): string[] {
    return Array.from(this.store.keys());
  }
}

/** Mock do CacheService com expiração baseada no relógio do harness (TTL padrão 600s, máx. 21600s). */
export class MockCache {
  private readonly store = new Map<string, { value: string; expiresAt: number }>();

  constructor(private readonly clock: HarnessClock) {}

  get(key: string): string | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.clock.now()) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  put(key: string, value: string, expirationInSeconds = 600): void {
    // O CacheService real só aceita TTL entre 1 e 21600s; fora disso lança em vez de ajustar.
    // O mock lança também para não mascarar um TTL inválido no Code.gs.
    const ttl = Number(expirationInSeconds);
    if (!Number.isFinite(ttl) || ttl < 1 || ttl > 21600) {
      throw new Error(`CacheService.put: expirationInSeconds inválido (${expirationInSeconds}); use 1..21600.`);
    }
    this.store.set(key, { value: String(value), expiresAt: this.clock.now() + ttl * 1000 });
  }

  remove(key: string): void {
    this.store.delete(key);
  }

  getAll(keys: string[]): Record<string, string> {
    const out: Record<string, string> = {};
    keys.forEach((k) => {
      const v = this.get(k);
      if (v !== null) out[k] = v;
    });
    return out;
  }

  putAll(values: Record<string, string>, expirationInSeconds?: number): void {
    Object.entries(values).forEach(([k, v]) => this.put(k, v, expirationInSeconds));
  }

  removeAll(keys: string[]): void {
    keys.forEach((k) => this.remove(k));
  }

  /** Expiração (epoch ms) da chave, ou null se ausente/expirada. Útil para asserts. */
  expiresAt(key: string): number | null {
    return this.get(key) === null ? null : (this.store.get(key) as { expiresAt: number }).expiresAt;
  }
}

export class MockLock {
  acquisitions = 0;
  releases = 0;
  private held = false;

  waitLock(): void {
    this.held = true;
    this.acquisitions += 1;
  }

  tryLock(): boolean {
    this.waitLock();
    return true;
  }

  releaseLock(): void {
    this.held = false;
    this.releases += 1;
  }

  hasLock(): boolean {
    return this.held;
  }
}

export class MockTextOutput {
  private mimeType = 'TEXT';

  constructor(private readonly content: string) {}

  setMimeType(mimeType: string): MockTextOutput {
    this.mimeType = mimeType;
    return this;
  }

  getMimeType(): string {
    return this.mimeType;
  }

  getContent(): string {
    return this.content;
  }

  /** Conteúdo parseado como JSON. */
  json(): AppsScriptResponse {
    return JSON.parse(this.content) as AppsScriptResponse;
  }
}

interface MockBlob {
  bytes: number[];
  contentType: string;
  name: string;
  getName(): string;
  getContentType(): string;
  getBytes(): number[];
}

export class MockDriveFile {
  readonly parents: MockDriveFolder[] = [];

  constructor(
    readonly id: string,
    readonly name: string,
    readonly blob: MockBlob | null = null
  ) {}

  getId(): string {
    return this.id;
  }

  getName(): string {
    return this.name;
  }

  getUrl(): string {
    return `https://drive.google.com/file/d/${this.id}/view`;
  }

  getParents(): MockIterator<MockDriveFolder> {
    return new MockIterator([...this.parents]);
  }
}

export class MockDriveFolder {
  readonly folders: MockDriveFolder[] = [];
  readonly files: MockDriveFile[] = [];

  constructor(
    private readonly drive: MockDrive,
    readonly id: string,
    readonly name: string
  ) {}

  getId(): string {
    return this.id;
  }

  getName(): string {
    return this.name;
  }

  getUrl(): string {
    return `https://drive.google.com/drive/folders/${this.id}`;
  }

  getFoldersByName(name: string): MockIterator<MockDriveFolder> {
    return new MockIterator(this.folders.filter((f) => f.name === name));
  }

  createFolder(name: string): MockDriveFolder {
    const folder = this.drive.newFolder(name);
    this.folders.push(folder);
    return folder;
  }

  createFile(blob: MockBlob): MockDriveFile {
    const file = this.drive.newFile(blob.getName(), blob);
    this.addFile(file);
    return file;
  }

  addFile(file: MockDriveFile): MockDriveFolder {
    if (!this.files.includes(file)) this.files.push(file);
    if (!file.parents.includes(this)) file.parents.push(this);
    return this;
  }
}

export class MockIterator<T> {
  private index = 0;

  constructor(private readonly items: T[]) {}

  hasNext(): boolean {
    return this.index < this.items.length;
  }

  next(): T {
    if (!this.hasNext()) throw new Error('Iterador sem mais itens.');
    return this.items[this.index++];
  }
}

export class MockDrive {
  private seq = 0;
  readonly folders = new Map<string, MockDriveFolder>();
  readonly files = new Map<string, MockDriveFile>();

  newFolder(name: string, id?: string): MockDriveFolder {
    const folder = new MockDriveFolder(this, id ?? `folder_${++this.seq}`, name);
    this.folders.set(folder.id, folder);
    return folder;
  }

  newFile(name: string, blob: MockBlob | null = null, id?: string): MockDriveFile {
    const file = new MockDriveFile(id ?? `file_${++this.seq}`, name, blob);
    this.files.set(file.id, file);
    return file;
  }

  getFolderById(id: string): MockDriveFolder {
    const existing = this.folders.get(id);
    if (existing) return existing;
    // Qualquer ID de pasta "existe" no mock (como a pasta fixa DRIVE_FOLDER_ID)
    return this.newFolder(`Pasta ${id}`, id);
  }

  getFileById(id: string): MockDriveFile {
    const existing = this.files.get(id);
    if (existing) return existing;
    return this.newFile(`Arquivo ${id}`, null, id);
  }
}

function formatDateInZone(date: Date, timeZone: string, pattern: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const tokens: Record<string, string> = {
    yyyy: get('year'),
    MM: get('month'),
    dd: get('day'),
    HH: get('hour'),
    mm: get('minute'),
    ss: get('second'),
  };
  return pattern.replace(/yyyy|MM|dd|HH|mm|ss/g, (t) => tokens[t]);
}

function createUtilities() {
  return {
    getUuid: (): string => globalThis.crypto.randomUUID(),
    formatDate: (date: Date, timeZone: string, pattern: string): string =>
      formatDateInZone(date, timeZone, pattern),
    base64Decode: (encoded: string): number[] =>
      Array.from(atob(String(encoded)), (ch) => ch.charCodeAt(0)),
    base64Encode: (data: string | number[]): string =>
      btoa(typeof data === 'string' ? data : String.fromCharCode(...data.map((b) => b & 0xff))),
    newBlob: (bytes: number[], contentType = 'application/octet-stream', name = 'blob'): MockBlob => ({
      bytes,
      contentType,
      name,
      getName: () => name,
      getContentType: () => contentType,
      getBytes: () => bytes,
    }),
    sleep: (): void => undefined,
  };
}

/* ============================================================================
 * Harness
 * ============================================================================ */

export interface AppsScriptHarness {
  readonly clock: HarnessClock;
  readonly spreadsheet: MockSpreadsheet;
  readonly properties: MockProperties;
  readonly cache: MockCache;
  readonly lock: MockLock;
  readonly drive: MockDrive;
  /** Mensagens gravadas via Logger.log / console.log dentro do script. */
  readonly logs: string[];
  /** SHEET_SCHEMAS lido do próprio Code.gs. */
  readonly schemas: Record<string, SheetSchema>;
  /** Chama doPost com o corpo bruto (string) e devolve o JSON da resposta. */
  postRaw(contents: string | null): AppsScriptResponse;
  /** Chama doPost com o payload serializado em JSON (como o front envia em text/plain). */
  post(payload: unknown): AppsScriptResponse;
  /** Atalho: envia { action, pin, ...extra }. `pin` padrão = TEST_PIN; use null para omitir. */
  action(action: string, extra?: Record<string, unknown>, options?: { pin?: string | null }): AppsScriptResponse;
  /** Executa uma função global do Code.gs (ex.: 'setupPlanilha', 'safeEqual_'). */
  run<T = unknown>(functionName: string, ...args: unknown[]): T;
  /** Avalia uma expressão no escopo global do script (ex.: 'PIN_MAX_FAILURES'). */
  evaluate<T = unknown>(expression: string): T;
  /** Lê uma aba como objetos usando o cabeçalho da linha 1 (sem conversão de tipos). */
  readSheet(name: string): SheetRow[];
  /** Valores brutos da aba (inclui cabeçalho). */
  readSheetValues(name: string): CellValue[][];
  /** Substitui o conteúdo da aba por cabeçalho + linhas (cria a aba se preciso). */
  writeSheet(name: string, rows: SheetRow[], headers?: string[]): MockSheet;
  /** Retorna a aba (ou lança se não existir). */
  sheet(name: string): MockSheet;
}

export function createAppsScriptHarness(options: HarnessOptions = {}): AppsScriptHarness {
  const clock = new HarnessClock(toEpoch(options.now ?? DEFAULT_TEST_NOW));
  const spreadsheet = new MockSpreadsheet(TEST_SPREADSHEET_ID);
  const properties = new MockProperties(options.scriptProperties ?? { APP_PIN: TEST_PIN });
  const cache = new MockCache(clock);
  const lock = new MockLock();
  const drive = new MockDrive();
  const logs: string[] = [];

  // A planilha também existe como arquivo no Drive (usado por setupPlanilha)
  drive.newFile('CestaGestão (teste)', null, TEST_SPREADSHEET_ID);

  const sandbox = {
    Date: createClockedDate(clock),
    console: {
      log: (...args: unknown[]) => logs.push(args.map(String).join(' ')),
      warn: (...args: unknown[]) => logs.push(args.map(String).join(' ')),
      error: (...args: unknown[]) => logs.push(args.map(String).join(' ')),
    },
    Logger: {
      log: (msg: unknown) => {
        logs.push(String(msg));
      },
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet,
      openById: () => spreadsheet,
    },
    PropertiesService: {
      getScriptProperties: () => properties,
    },
    CacheService: {
      getScriptCache: () => cache,
    },
    LockService: {
      getScriptLock: () => lock,
    },
    ContentService: {
      createTextOutput: (content: string) => new MockTextOutput(String(content)),
      MimeType: { JSON: 'JSON', TEXT: 'TEXT' },
    },
    DriveApp: {
      getFolderById: (id: string) => drive.getFolderById(id),
      getFileById: (id: string) => drive.getFileById(id),
    },
    Utilities: createUtilities(),
    UrlFetchApp: {
      fetch: (url: string, params: unknown) => {
        if (!options.urlFetch) {
          throw new Error('UrlFetchApp.fetch não configurado no harness (use options.urlFetch).');
        }
        const res = options.urlFetch(url, params);
        return { getResponseCode: () => res.code, getContentText: () => res.body };
      },
    },
  };

  const context: Context = createContext(sandbox);
  runInContext(readFileSync(CODE_GS_URL, 'utf8'), context, { filename: 'Code.gs' });

  const evaluate = <T = unknown>(expression: string): T => runInContext(expression, context) as T;
  const schemas = evaluate<Record<string, SheetSchema>>('SHEET_SCHEMAS');

  const run = <T = unknown>(functionName: string, ...args: unknown[]): T => {
    const fn = context[functionName];
    if (typeof fn !== 'function') {
      throw new Error(`Função não encontrada no Code.gs: ${functionName}`);
    }
    return (fn as (...a: unknown[]) => T)(...args);
  };

  const postRaw = (contents: string | null): AppsScriptResponse => {
    const event = contents === null ? {} : { postData: { contents, type: 'text/plain', length: contents.length } };
    const output = run<MockTextOutput>('doPost', event);
    return output.json();
  };

  const sheet = (name: string): MockSheet => {
    const s = spreadsheet.getSheetByName(name);
    if (!s) throw new Error(`Aba não encontrada no harness: ${name}`);
    return s;
  };

  const writeSheet = (name: string, rows: SheetRow[], headers?: string[]): MockSheet => {
    const target = spreadsheet.getSheetByName(name) ?? spreadsheet.insertSheet(name);
    const cols =
      headers ??
      schemas[name]?.headers ??
      Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
    target.clear();
    target.appendRow(cols);
    rows.forEach((row) => {
      const unknownKeys = Object.keys(row).filter((k) => !cols.includes(k));
      if (unknownKeys.length > 0) {
        throw new Error(`Colunas desconhecidas para a aba ${name}: ${unknownKeys.join(', ')}`);
      }
      target.appendRow(cols.map((h) => (row[h] === undefined ? '' : row[h])));
    });
    return target;
  };

  const readSheet = (name: string): SheetRow[] => {
    const values = sheet(name).snapshotValues();
    if (values.length === 0) return [];
    const headers = values[0].map((h) => String(h));
    return values
      .slice(1)
      .filter((row) => row.some((v) => !isEmptyCell(v)))
      .map((row) => {
        const obj: SheetRow = {};
        headers.forEach((h, i) => {
          if (h) obj[h] = row[i] === undefined ? '' : row[i];
        });
        return obj;
      });
  };

  if (options.createSchemaSheets !== false) {
    Object.keys(schemas).forEach((name) => writeSheet(name, []));
  }
  Object.entries(options.sheets ?? {}).forEach(([name, rows]) => writeSheet(name, rows));

  return {
    clock,
    spreadsheet,
    properties,
    cache,
    lock,
    drive,
    logs,
    schemas,
    postRaw,
    post: (payload: unknown) => postRaw(JSON.stringify(payload)),
    action: (action, extra = {}, opts = {}) => {
      const pin = opts.pin === undefined ? TEST_PIN : opts.pin;
      const payload: Record<string, unknown> = { action, ...extra };
      if (pin !== null) payload.pin = pin;
      return postRaw(JSON.stringify(payload));
    },
    run,
    evaluate,
    readSheet,
    readSheetValues: (name: string) => sheet(name).snapshotValues(),
    writeSheet,
    sheet,
  };
}
