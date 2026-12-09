import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Cloud,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  buildMonthlyClosingCsv,
  buildMonthlyClosingData,
  buildMonthlyClosingHtml,
  downloadCsvFile,
  openPrintableReport,
} from '../lib/reports';
import { pingAppsScript } from '../services/storageService';
import type { AppMode } from '../types';

const DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/18vMv-weiRubQw0N-ro48eVa5k_jtE8gt';
const SPREADSHEET_URL =
  'https://docs.google.com/spreadsheets/d/1qOQqy2gQp1sWYK4ehISnLhxtJjAVIoz1IREFKpsJvbk/edit';

export function SettingsPage() {
  const { settings, snapshot, updateSettings, resetDemo, showToast } = useApp();

  const [mode, setMode] = useState<AppMode>(settings.mode);
  const [companyName, setCompanyName] = useState(settings.companyName);
  const [appsScriptUrl, setAppsScriptUrl] = useState(settings.appsScriptUrl);
  const [pin, setPin] = useState(settings.pin);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [testing, setTesting] = useState(false);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    await updateSettings({
      mode,
      companyName: companyName.trim() || 'CestaGestão',
      appsScriptUrl: appsScriptUrl.trim(),
      pin: pin.trim(),
    });
    showToast('Configurações atualizadas.');
  }

  async function handleTestConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const info = await pingAppsScript({
        ...settings,
        mode: 'sheets',
        appsScriptUrl: appsScriptUrl.trim(),
        pin: pin.trim(),
      });
      setTestResult({
        ok: true,
        message: `Conexão OK! Planilha sincronizada (${info.companyName || 'CestaGestão'}).`,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Falha ao conectar.',
      });
    } finally {
      setTesting(false);
    }
  }

  function handleExportJson() {
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cestagestao-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportClosingCsv() {
    const ym = new Date().toISOString().slice(0, 7);
    const data = buildMonthlyClosingData(
      snapshot.sales,
      snapshot.saleItems,
      snapshot.purchases,
      snapshot.installments,
      ym
    );
    downloadCsvFile(`fechamento-${ym}.csv`, buildMonthlyClosingCsv(data));
    showToast('Fechamento mensal CSV exportado.');
  }

  function handleOpenClosingPdf() {
    const ym = new Date().toISOString().slice(0, 7);
    const data = buildMonthlyClosingData(
      snapshot.sales,
      snapshot.saleItems,
      snapshot.purchases,
      snapshot.installments,
      ym
    );
    const opened = openPrintableReport(
      buildMonthlyClosingHtml(settings.companyName, data)
    );
    if (!opened) {
      showToast('Permita pop-ups para visualizar o PDF/Impressão.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
          Configurações & Conexão Google
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Conecte o app à sua planilha do Google Sheets ou utilize o Modo Demo local.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Modo de Operação
          </label>
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setMode('demo')}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                mode === 'demo'
                  ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <Database className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <p className="text-xs font-bold">Modo Demo (Local)</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Dados salvos no navegador com simulação de leitura de foto.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMode('sheets')}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                mode === 'sheets'
                  ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <p className="text-xs font-bold">Google Sheets + Apps Script</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Grava direto na planilha, salva fotos no Drive e usa Gemini Vision.
                </p>
              </div>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="cfg-company" className="block text-xs font-medium">
              Nome da Empresa
            </label>
            <input
              id="cfg-company"
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label htmlFor="cfg-pin" className="block text-xs font-medium">
              PIN de Acesso (Apps Script)
            </label>
            <input
              id="cfg-pin"
              type="password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Mesmo APP_PIN configurado no script"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="cfg-url" className="block text-xs font-medium">
              URL do Web App (Google Apps Script)
            </label>
            <input
              id="cfg-url"
              type="url"
              value={appsScriptUrl}
              onChange={(e) => setAppsScriptUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        {testResult ? (
          <div
            className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-medium ${
              testResult.ok
                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                : 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{testResult.message}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={() => void handleTestConnection()}
            disabled={testing || !appsScriptUrl.trim()}
            className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {testing ? 'Testando...' : 'Testar Conexão'}
          </button>

          <button
            type="submit"
            className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            Salvar Configurações
          </button>
        </div>
      </form>

      {/* Links úteis & Backup */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-bold">Links do Google Drive & Planilha</h2>
          <p className="mt-1 text-xs text-slate-500">
            Acesse rapidamente a base de dados e a pasta onde os comprovantes são salvos.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={SPREADSHEET_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Abrir Planilha Google
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href={DRIVE_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Pasta do Drive
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-bold">Fechamento, Backup & Demo</h2>
          <p className="mt-1 text-xs text-slate-500">
            Exporte o fechamento do mês (Excel/PDF), baixe um backup JSON ou restaure o Demo.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportClosingCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              Fechamento CSV
            </button>
            <button
              type="button"
              onClick={handleOpenClosingPdf}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Fechamento PDF
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar JSON
            </button>
            <button
              type="button"
              onClick={resetDemo}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restaurar Demo
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
