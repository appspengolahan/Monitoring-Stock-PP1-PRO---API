import React, { useState, useMemo, useEffect } from 'react';
import { KomoditasData } from '../../types';
import { 
  Search, 
  Filter, 
  Calendar, 
  Clock, 
  Layers, 
  Download, 
  Sparkles,
  HelpCircle,
  FileSpreadsheet,
  Sliders,
  Calculator,
  RefreshCw,
  AlertCircle,
  Printer,
  X
} from 'lucide-react';
import { GasService } from '../../services/gasService';
import { exportToPdf, PdfOrientation, PdfPaperSize } from '../../services/pdfExport';
import { SktSkmSettingsModal } from '../modals/SktSkmSettingsModal';
import { formatTanggalIndo, getTodayKey, getTanggalKey } from '../../utils/dateUtils';
import { KalkulatorEstimasiStock } from './KalkulatorEstimasiStock';

interface SaldoKodePanelProps {
  data: KomoditasData[];
  initialCommodity?: string;
  isPublicView?: boolean;
  allowKalkulatorInPublic?: boolean;
}

interface FlattenedKode {
  komoditas: string;
  satuan: string;
  nama: string;
  saldo: number;
  saldoSKT?: number;
  saldoSKM?: number;
  kategoriProduksi?: 'Murni SKT' | 'Murni SKM' | 'Gabungan' | 'Nol';
  tanggalTerakhir?: string;
}

export const SaldoKodePanel: React.FC<SaldoKodePanelProps> = ({
  data,
  initialCommodity = 'all',
  isPublicView = false,
  allowKalkulatorInPublic = false
}) => {
  const canShowKalkulator = !isPublicView || allowKalkulatorInPublic;
  const [filterKomoditas, setFilterKomoditas] = useState<string>(initialCommodity);
  const [filterGrade, setFilterGrade] = useState<string>('all');
  const [filterProduksi, setFilterProduksi] = useState<'all' | 'SKT' | 'SKM' | 'Gabungan'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSnapshotMode, setIsSnapshotMode] = useState<boolean>(false);
  const [snapshotDate, setSnapshotDate] = useState<string>(() => getTodayKey());
  const [hideZero, setHideZero] = useState<boolean>(true);
  const [isSktSkmModalOpen, setIsSktSkmModalOpen] = useState<boolean>(false);
  const [subTab, setSubTab] = useState<'saldo_list' | 'kalkulator'>('saldo_list');
  const [sktSkmVersion, setSktSkmVersion] = useState<number>(0);
  // Verifikasi snapshot historis langsung dari sheet (on-demand khusus untuk tanggal lama di luar jendela 15 mutasi terakhir)
  const [directSnapshotOverrides, setDirectSnapshotOverrides] = useState<Record<string, Record<string, number>>>({});
  const [isVerifyingHistorical, setIsVerifyingHistorical] = useState<boolean>(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [pdfOrientation, setPdfOrientation] = useState<PdfOrientation>('portrait');
  const [pdfPaperSize, setPdfPaperSize] = useState<PdfPaperSize>('a4');

  // Listen to SKT/SKM config changes from anywhere in the app
  useEffect(() => {
    const handleConfigChange = () => setSktSkmVersion(v => v + 1);
    window.addEventListener('stockpp1_skt_skm_config_changed', handleConfigChange);
    return () => window.removeEventListener('stockpp1_skt_skm_config_changed', handleConfigChange);
  }, []);

  // Sync initialCommodity if parent updates
  useEffect(() => {
    if (initialCommodity) {
      setFilterKomoditas(initialCommodity);
    }
  }, [initialCommodity]);

  // Available grade options
  const gradeOptions = useMemo(() => {
    if (filterKomoditas === 'all') {
      return data.map(k => ({
        komoditas: k.komoditas,
        kodes: k.kodeList.map(item => item.nama)
      }));
    }
    const target = data.find(k => k.komoditas === filterKomoditas);
    return target ? [{ komoditas: target.komoditas, kodes: target.kodeList.map(i => i.nama) }] : [];
  }, [data, filterKomoditas]);

  // Compute live or snapshot items (selalu menghitung langsung dari data live + mutasi asli kartu stok)
  const { flattenedItems, outOfWindowByKomoditas } = useMemo(() => {
    const list: FlattenedKode[] = [];
    const outOfWindow: { komoditas: string; kodes: string[] }[] = [];

    data.forEach(k => {
      if (filterKomoditas !== 'all' && k.komoditas !== filterKomoditas) {
        return;
      }

      if (isSnapshotMode && snapshotDate) {
        // Hitung snapshot langsung dari data live 'k' tanpa cache basi & tanpa entri rekonsiliasi sintetis
        const snapshot = GasService.getSaldoPerTanggal(k.komoditas, snapshotDate, k);
        const overrideKey = `${k.komoditas}__${snapshotDate}`;
        const directOverrides = directSnapshotOverrides[overrideKey];

        if (snapshot.outOfWindowKodes && snapshot.outOfWindowKodes.length > 0) {
          const remaining = directOverrides
            ? snapshot.outOfWindowKodes.filter(kode => directOverrides[kode] === undefined)
            : snapshot.outOfWindowKodes;
          if (remaining.length > 0) {
            outOfWindow.push({ komoditas: k.komoditas, kodes: remaining });
          }
        }

        snapshot.kodeList.forEach(item => {
          const verifiedSaldo = directOverrides && directOverrides[item.nama] !== undefined
            ? directOverrides[item.nama]
            : item.saldo;
          list.push({
            komoditas: k.komoditas,
            satuan: k.satuan,
            nama: item.nama,
            saldo: verifiedSaldo,
            saldoSKT: item.saldoSKT,
            saldoSKM: item.saldoSKM,
            kategoriProduksi: item.kategoriProduksi,
            tanggalTerakhir: snapshotDate
          });
        });
      } else {
        // Standard live running saldo
        k.kodeList.forEach(item => {
          // Cari mutasi ASLI kartu stok paling baru yang sesuai dengan kode ini (abaikan mutasi rekonsiliasi sintetis)
          const matchedMutasi = (k.mutasiTerbaru || []).filter(
            m => m.kode === item.nama && m.tanggal && !GasService.isSyntheticReconciliationMutasi(m)
          );
          let latestMutasiDate: string | undefined = undefined;
          let latestMutasiKey = '';
          matchedMutasi.forEach(m => {
            const key = getTanggalKey(m.tanggal);
            if (key && key > latestMutasiKey) {
              latestMutasiKey = key;
              latestMutasiDate = m.tanggal || undefined;
            }
          });

          // Prioritaskan tanggal mutasi asli terbaru jika lebih baru atau sama dengan item.tanggalTerakhir
          let computedDate: string | undefined = item.tanggalTerakhir || undefined;
          const computedKey = computedDate ? getTanggalKey(computedDate) : '';
          if (latestMutasiDate && (!computedKey || latestMutasiKey >= computedKey)) {
            computedDate = latestMutasiDate;
          }

          list.push({
            komoditas: k.komoditas,
            satuan: k.satuan,
            nama: item.nama,
            saldo: item.saldo,
            saldoSKT: item.saldoSKT,
            saldoSKM: item.saldoSKM,
            kategoriProduksi: item.kategoriProduksi,
            tanggalTerakhir: computedDate || undefined
          });
        });
      }
    });

    return { flattenedItems: list, outOfWindowByKomoditas: outOfWindow };
  }, [data, filterKomoditas, isSnapshotMode, snapshotDate, directSnapshotOverrides]);

  const totalOutOfWindowCount = useMemo(
    () => outOfWindowByKomoditas.reduce((sum, entry) => sum + entry.kodes.length, 0),
    [outOfWindowByKomoditas]
  );

  const handleVerifyHistoricalFromSheet = async () => {
    if (isVerifyingHistorical || outOfWindowByKomoditas.length === 0 || !snapshotDate) return;
    setIsVerifyingHistorical(true);
    try {
      const updates: Record<string, Record<string, number>> = {};
      for (const group of outOfWindowByKomoditas) {
        const fetched = await GasService.fetchDirectSnapshotForKodes(
          group.komoditas,
          snapshotDate,
          group.kodes
        );
        if (Object.keys(fetched).length > 0) {
          const overrideKey = `${group.komoditas}__${snapshotDate}`;
          updates[overrideKey] = {
            ...(directSnapshotOverrides[overrideKey] || {}),
            ...fetched
          };
        }
      }
      if (Object.keys(updates).length > 0) {
        setDirectSnapshotOverrides(prev => ({ ...prev, ...updates }));
      }
    } finally {
      setIsVerifyingHistorical(false);
    }
  };

  // Check if current view has SKT / SKM data breakdown active
  const hasProduksiBreakdown = useMemo(() => {
    if (filterKomoditas !== 'all') {
      return GasService.isSktSkmActiveForKomoditas(filterKomoditas);
    }
    return flattenedItems.some(i => GasService.isSktSkmActiveForKomoditas(i.komoditas));
  }, [flattenedItems, filterKomoditas, sktSkmVersion]);

  // Filter items
  const filteredItems = useMemo(() => {
    return flattenedItems.filter(item => {
      if (filterGrade !== 'all' && item.nama !== filterGrade) {
        return false;
      }

      if (hideZero && (item.saldo === 0 || !item.saldo)) {
        return false;
      }

      if (filterProduksi !== 'all') {
        if (!GasService.isSktSkmActiveForKomoditas(item.komoditas)) {
          return false;
        }
        if (filterProduksi === 'SKT') {
          if (item.kategoriProduksi !== 'Murni SKT' && !(item.saldoSKT && item.saldoSKT > 0 && !item.saldoSKM)) {
            return false;
          }
        } else if (filterProduksi === 'SKM') {
          if (item.kategoriProduksi !== 'Murni SKM' && !(item.saldoSKM && item.saldoSKM > 0 && !item.saldoSKT)) {
            return false;
          }
        } else if (filterProduksi === 'Gabungan') {
          if (item.kategoriProduksi !== 'Gabungan' && !(item.saldoSKT && item.saldoSKT > 0 && item.saldoSKM && item.saldoSKM > 0)) {
            return false;
          }
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = item.nama.toLowerCase().includes(q);
        const matchBahan = item.komoditas.toLowerCase().includes(q);
        if (!matchName && !matchBahan) return false;
      }

      return true;
    });
  }, [flattenedItems, filterGrade, filterProduksi, hideZero, searchQuery, sktSkmVersion]);

  // Aggregate totals
  const totalSaldo = useMemo(() => {
    return filteredItems.reduce((acc, curr) => acc + (curr.saldo || 0), 0);
  }, [filteredItems]);

  const totalSaldoSKT = useMemo(() => {
    return filteredItems.reduce((acc, curr) => {
      if (!GasService.isSktSkmActiveForKomoditas(curr.komoditas)) return acc;
      return acc + (curr.saldoSKT || 0);
    }, 0);
  }, [filteredItems, sktSkmVersion]);

  const totalSaldoSKM = useMemo(() => {
    return filteredItems.reduce((acc, curr) => {
      if (!GasService.isSktSkmActiveForKomoditas(curr.komoditas)) return acc;
      return acc + (curr.saldoSKM || 0);
    }, 0);
  }, [filteredItems, sktSkmVersion]);

  const countSKT = useMemo(() => {
    return flattenedItems.filter(i => GasService.isSktSkmActiveForKomoditas(i.komoditas) && (i.kategoriProduksi === 'Murni SKT' || (i.saldoSKT && i.saldoSKT > 0 && !i.saldoSKM))).length;
  }, [flattenedItems, sktSkmVersion]);

  const countSKM = useMemo(() => {
    return flattenedItems.filter(i => GasService.isSktSkmActiveForKomoditas(i.komoditas) && (i.kategoriProduksi === 'Murni SKM' || (i.saldoSKM && i.saldoSKM > 0 && !i.saldoSKT))).length;
  }, [flattenedItems, sktSkmVersion]);

  const countGabungan = useMemo(() => {
    return flattenedItems.filter(i => GasService.isSktSkmActiveForKomoditas(i.komoditas) && (i.kategoriProduksi === 'Gabungan' || (i.saldoSKT && i.saldoSKT > 0 && i.saldoSKM && i.saldoSKM > 0))).length;
  }, [flattenedItems, sktSkmVersion]);

  const formatNumber = (num: number): string => {
    return Number(num).toLocaleString('id-ID', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    });
  };

  // Buka modal opsi Cetak & Export PDF (otomatis rekomendasikan orientasi sesuai jumlah kolom)
  const openExportModal = () => {
    setPdfOrientation(hasProduksiBreakdown && !isSnapshotMode ? 'landscape' : 'portrait');
    setIsExportModalOpen(true);
  };

  // Export PDF atau Cetak Langsung sesuai orientasi & ukuran kertas pilihan user
  const handleExportPdf = (action: 'download' | 'print') => {
    const title = isSnapshotMode
      ? `Saldo Persediaan Bahan PP1 (Snapshot per ${snapshotDate})`
      : hasProduksiBreakdown
        ? 'Saldo Terkini per Kode (Rincian SKT, SKM & Gabungan)'
        : 'Saldo Terkini per Kode / Grade';

    const head: string[] = isSnapshotMode
      ? ['BAHAN', 'KODE / GRADE', 'SALDO HISTORIS (KG)']
      : hasProduksiBreakdown
        ? ['BAHAN', 'KODE / GRADE', 'TIPE PRODUKSI', 'SKT (KG)', 'SKM (KG)', 'TOTAL (KG)']
        : ['BAHAN', 'KODE / GRADE', 'MUTASI TERAKHIR', 'SALDO TERKINI (KG)'];

    const rightAlignColumnIndices: number[] = isSnapshotMode
      ? [2]
      : hasProduksiBreakdown
        ? [3, 4, 5]
        : [3];

    const body = filteredItems.map(item => {
      if (isSnapshotMode) {
        return [item.komoditas, item.nama, formatNumber(item.saldo)];
      }
      if (hasProduksiBreakdown) {
        return [
          item.komoditas,
          item.nama,
          item.kategoriProduksi || '—',
          formatNumber(item.saldoSKT || 0),
          formatNumber(item.saldoSKM || 0),
          formatNumber(item.saldo)
        ];
      }
      return [item.komoditas, item.nama, formatTanggalIndo(item.tanggalTerakhir), formatNumber(item.saldo)];
    });

    const infoLines = [
      `Filter Bahan: ${filterKomoditas === 'all' ? 'Semua Bahan' : filterKomoditas}`,
      `Filter Produksi: ${filterProduksi === 'all' ? 'Semua Jalur (SKT + SKM)' : filterProduksi}`,
      `Jumlah Kode / Grade: ${filteredItems.length} | Total Saldo: ${formatNumber(totalSaldo)} Kg`
    ];

    if (hasProduksiBreakdown) {
      infoLines.push(`Rincian Saldo: SKT (Tangan) = ${formatNumber(totalSaldoSKT)} Kg | SKM (Mesin) = ${formatNumber(totalSaldoSKM)} Kg`);
    }

    setIsExportModalOpen(false);
    exportToPdf({
      title,
      infoLines,
      head,
      body,
      fileName: `Saldo_Kode_PP1_${isSnapshotMode ? snapshotDate : 'Terkini'}_${pdfOrientation === 'portrait' ? 'Portrait' : 'Landscape'}`,
      action,
      orientation: pdfOrientation,
      paperSize: pdfPaperSize,
      rightAlignColumnIndices
    });
  };

  return (
    <div className="space-y-4">
      {/* Sub Navigation Bar: Saldo Kode vs Kalkulator Estimasi Stock (Hanya tampil jika kalkulator diizinkan) */}
      {canShowKalkulator && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-2.5 sm:px-4 rounded-2xl border border-slate-200/90 shadow-2xs">
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl text-xs font-semibold overflow-x-auto">
            <button
              onClick={() => setSubTab('saldo_list')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg whitespace-nowrap transition-all ${
                subTab === 'saldo_list' ? 'bg-white text-blue-700 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Kartu Saldo Bahan</span>
            </button>
            <button
              onClick={() => setSubTab('kalkulator')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg whitespace-nowrap transition-all ${
                subTab === 'kalkulator' ? 'bg-indigo-600 text-white shadow-2xs font-bold' : 'text-indigo-900 hover:text-indigo-950 hover:bg-indigo-50/50'
              }`}
            >
              <Calculator className="w-3.5 h-3.5 text-amber-300" />
              <span>Kalkulator Estimasi Stock &amp; Planing</span>
              <span className="text-[10px] bg-amber-400 text-slate-950 px-1.5 py-0.2 rounded-full font-bold ml-0.5">Baru</span>
            </button>
          </div>

          <div className="text-[11px] text-slate-500 font-medium px-1 hidden sm:block">
            {subTab === 'saldo_list' 
              ? 'Menampilkan saldo kartu stok berjalan PP1' 
              : 'Menghubungkan resep DATABASEPRUF dengan stok riil Rajang II & Cengkeh'}
          </div>
        </div>
      )}

      {canShowKalkulator && subTab === 'kalkulator' ? (
        <KalkulatorEstimasiStock komoditasList={data} />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
          {/* Header - Compact */}
          <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
            {isSnapshotMode ? 'Saldo Bahan (Snapshot Historis)' : 'Saldo Bahan Terkini'}
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
            {isSnapshotMode 
              ? `Saldo dihitung seolah-olah dicek pada tanggal ${formatTanggalIndo(snapshotDate)}`
              : 'Daftar stok per tab kartu persediaan berjalan'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setIsSktSkmModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300/80 transition-colors shrink-0 cursor-pointer"
            title="Atur bahan baku mana saja yang mengaktifkan fitur pemisahan SKT & SKM"
          >
            <Sliders className="w-3.5 h-3.5 text-amber-700" />
            <span>Pengaturan SKT / SKM</span>
          </button>

          <button
            onClick={openExportModal}
            disabled={filteredItems.length === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 transition-colors shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            title="Pilih orientasi (Portrait / Landscape), ukuran kertas (A4 / F4), lalu Cetak Langsung atau Download PDF"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak / Export PDF</span>
          </button>
        </div>
      </div>

      {/* Filter Bar - Compact */}
      <div className="px-4 py-3 sm:px-5 sm:py-3 bg-slate-50/70 border-b border-slate-200 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {/* Bahan */}
          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-0.5">
              Bahan
            </label>
            <select
              value={filterKomoditas}
              onChange={e => {
                setFilterKomoditas(e.target.value);
                setFilterGrade('all');
              }}
              className="w-full text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
            >
              <option value="all">Semua Bahan</option>
              {data.map(k => (
                <option key={k.komoditas} value={k.komoditas}>
                  {k.komoditas}
                </option>
              ))}
            </select>
          </div>

          {/* Grade / Kode */}
          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-0.5">
              Grade / Kode
            </label>
            <select
              value={filterGrade}
              onChange={e => setFilterGrade(e.target.value)}
              className="w-full text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
            >
              <option value="all">Semua Grade</option>
              {gradeOptions.map(group => (
                <optgroup key={group.komoditas} label={group.komoditas}>
                  {group.kodes.map(kode => (
                    <option key={kode} value={kode}>
                      {kode}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {/* Search */}
          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-0.5">
              Pencarian Grade
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Cari nama grade/kode..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>

        {/* Snapshot Toggle & Checkbox - Compact */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/60">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsSnapshotMode(!isSnapshotMode)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-all flex items-center gap-1.5 ${
                isSnapshotMode
                  ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{isSnapshotMode ? 'Mode Snapshot: AKTIF' : 'Hitung Saldo per Tanggal'}</span>
            </button>

            {isSnapshotMode && (
              <div className="flex items-center gap-1 animate-in fade-in duration-200">
                <input
                  type="date"
                  value={snapshotDate}
                  onChange={e => setSnapshotDate(e.target.value)}
                  className="text-xs bg-white border border-blue-300 rounded-md px-2 py-1 text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                />
              </div>
            )}
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={hideZero}
              onChange={e => setHideZero(e.target.checked)}
              className="rounded-sm border-slate-300 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5"
            />
            <span className="text-[11px]">Sembunyikan Saldo 0</span>
          </label>
        </div>

        {/* Jalur Produksi Filter Tabs (Muncul otomatis saat data memuat SKT/SKM) */}
        {hasProduksiBreakdown && (
          <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mr-1">
              Jalur Produksi:
            </span>
            <button
              onClick={() => setFilterProduksi('all')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-all cursor-pointer ${
                filterProduksi === 'all'
                  ? 'bg-slate-800 text-white border-slate-800 shadow-2xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Semua ({flattenedItems.length})
            </button>
            <button
              onClick={() => setFilterProduksi('SKT')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-all flex items-center gap-1.5 cursor-pointer ${
                filterProduksi === 'SKT'
                  ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                  : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-50'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-amber-500"></span>
              <span>Murni SKT ({countSKT})</span>
            </button>
            <button
              onClick={() => setFilterProduksi('SKM')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-all flex items-center gap-1.5 cursor-pointer ${
                filterProduksi === 'SKM'
                  ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                  : 'bg-white text-blue-800 border-blue-300 hover:bg-blue-50'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-blue-500"></span>
              <span>Murni SKM ({countSKM})</span>
            </button>
            <button
              onClick={() => setFilterProduksi('Gabungan')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-all flex items-center gap-1.5 cursor-pointer ${
                filterProduksi === 'Gabungan'
                  ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                  : 'bg-white text-purple-800 border-purple-300 hover:bg-purple-50'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-purple-500"></span>
              <span>Gabungan SKT &amp; SKM ({countGabungan})</span>
            </button>
          </div>
        )}
      </div>

      {/* Summary Card - Compact */}
      <div className="px-4 py-2.5 sm:px-5 sm:py-2.5 bg-slate-50 border-b border-slate-200">
        {hasProduksiBreakdown ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="bg-white px-3 py-1.5 rounded-lg border border-slate-200">
              <span className="text-[10px] font-semibold uppercase text-slate-500 block">
                Jumlah Kode
              </span>
              <span className="text-sm sm:text-base font-bold text-slate-900 font-mono tabular-nums leading-tight">
                {filteredItems.length}
              </span>
            </div>

            <div className="bg-white px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50/20">
              <span className="text-[10px] font-semibold uppercase text-amber-700 block flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                Saldo SKT (Tangan)
              </span>
              <span className="text-sm sm:text-base font-bold text-amber-900 font-mono tabular-nums leading-tight">
                {formatNumber(totalSaldoSKT)} <span className="text-[10px] font-normal text-slate-500">Kg</span>
              </span>
            </div>

            <div className="bg-white px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50/20">
              <span className="text-[10px] font-semibold uppercase text-blue-700 block flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                Saldo SKM (Mesin)
              </span>
              <span className="text-sm sm:text-base font-bold text-blue-900 font-mono tabular-nums leading-tight">
                {formatNumber(totalSaldoSKM)} <span className="text-[10px] font-normal text-slate-500">Kg</span>
              </span>
            </div>

            <div className="bg-white px-3 py-1.5 rounded-lg border border-slate-200">
              <span className="text-[10px] font-semibold uppercase text-slate-500 block">
                Total Akumulasi
              </span>
              <span className="text-sm sm:text-base font-bold text-slate-900 font-mono tabular-nums leading-tight">
                {formatNumber(totalSaldo)} <span className="text-[10px] font-normal text-slate-500">Kg</span>
              </span>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 max-w-md">
            <div className="bg-white px-3 py-1.5 rounded-lg border border-slate-200">
              <span className="text-[10px] font-semibold uppercase text-slate-500 block">
                Jumlah Kode / Grade
              </span>
              <span className="text-sm sm:text-base font-bold text-slate-900 font-mono tabular-nums leading-tight">
                {filteredItems.length}
              </span>
            </div>

            <div className="bg-white px-3 py-1.5 rounded-lg border border-slate-200">
              <span className="text-[10px] font-semibold uppercase text-slate-500 block">
                Total Akumulasi Saldo
              </span>
              <span className="text-sm sm:text-base font-bold text-blue-800 font-mono tabular-nums leading-tight">
                {formatNumber(totalSaldo)} <span className="text-[10px] font-normal text-slate-500">Kg</span>
              </span>
            </div>
          </div>
        )}

        {isSnapshotMode && (
          <div className="mt-1.5 space-y-1.5">
            <p className="text-[10.5px] text-slate-500 flex items-center gap-1">
              <Clock className="w-3 h-3 text-blue-600 shrink-0" />
              <span>
                Saldo dihitung seolah-olah dicek pada <strong>{formatTanggalIndo(snapshotDate)}</strong> — mutasi kartu stok setelah tanggal ini diabaikan untuk verifikasi data.
              </span>
            </p>
            {totalOutOfWindowCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                <div className="flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>
                    <strong>{totalOutOfWindowCount} kode</strong> memiliki riwayat mutasi lebih dari 15 baris setelah tanggal ini. Klik untuk verifikasi langsung dari Google Sheet sumber.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleVerifyHistoricalFromSheet}
                  disabled={isVerifyingHistorical}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-60 transition-colors cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3 h-3 ${isVerifyingHistorical ? 'animate-spin' : ''}`} />
                  <span>{isVerifyingHistorical ? 'Memverifikasi Sheet...' : 'Verifikasi Langsung dari Sheet'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Table - Compact Row Density */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-100/90 border-b border-slate-200 text-[10.5px] font-semibold text-slate-600 uppercase tracking-wider">
              <th className="py-2 px-3 sm:px-4">Bahan</th>
              <th className="py-2 px-3 sm:px-4">Kode / Grade</th>
              {hasProduksiBreakdown && <th className="py-2 px-3 sm:px-4">Tipe Produksi</th>}
              {!isSnapshotMode && <th className="py-2 px-3 sm:px-4">Mutasi Terakhir</th>}
              <th className="py-2 px-3 sm:px-4 text-right">Saldo {isSnapshotMode ? 'Snapshot' : 'Terkini'} (Kg)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {filteredItems.length === 0 ? (
              <tr>
                <td colSpan={isSnapshotMode ? (hasProduksiBreakdown ? 4 : 3) : (hasProduksiBreakdown ? 5 : 4)} className="py-8 text-center text-slate-400">
                  Tidak ada data kode/grade yang cocok dengan filter.
                </td>
              </tr>
            ) : (
              filteredItems.map((item, idx) => (
                <tr key={`${item.komoditas}-${item.nama}-${idx}`} className="hover:bg-slate-50/90 transition-colors">
                  <td className="py-1.5 px-3 sm:px-4 whitespace-nowrap text-slate-600 font-medium">
                    {item.komoditas}
                  </td>
                  <td className="py-1.5 px-3 sm:px-4 whitespace-nowrap font-bold text-slate-900">
                    {item.nama}
                  </td>
                  {hasProduksiBreakdown && (
                    <td className="py-1.5 px-3 sm:px-4 whitespace-nowrap">
                      {GasService.isSktSkmActiveForKomoditas(item.komoditas) && item.kategoriProduksi === 'Murni SKT' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                          Murni SKT
                        </span>
                      ) : GasService.isSktSkmActiveForKomoditas(item.komoditas) && item.kategoriProduksi === 'Murni SKM' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                          Murni SKM
                        </span>
                      ) : GasService.isSktSkmActiveForKomoditas(item.komoditas) && item.kategoriProduksi === 'Gabungan' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-purple-50 text-purple-800 border border-purple-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-purple-500"></span>
                          Gabungan
                        </span>
                      ) : (
                        <span className="text-slate-400 text-[11px]">—</span>
                      )}
                    </td>
                  )}
                  {!isSnapshotMode && (
                    <td className="py-1.5 px-3 sm:px-4 whitespace-nowrap text-slate-500 font-medium">
                      {formatTanggalIndo(item.tanggalTerakhir)}
                    </td>
                  )}
                  <td className="py-1.5 px-3 sm:px-4 whitespace-nowrap text-right font-mono tabular-nums">
                    <div className="font-bold text-slate-900">
                      {formatNumber(item.saldo)}{' '}
                      <span className="text-[10px] font-normal text-slate-500">{item.satuan}</span>
                    </div>
                    {hasProduksiBreakdown && GasService.isSktSkmActiveForKomoditas(item.komoditas) && (item.saldoSKT !== undefined || item.saldoSKM !== undefined) && item.saldo > 0 && (
                      <div className="text-[10px] text-slate-500 font-mono tracking-tight flex items-center justify-end gap-1 mt-0.5">
                        <span className="text-amber-800 bg-amber-50/90 px-1 py-0.2 rounded border border-amber-200/60 font-medium">
                          SKT: {formatNumber(item.saldoSKT || 0)}
                        </span>
                        <span className="text-blue-800 bg-blue-50/90 px-1 py-0.2 rounded border border-blue-200/60 font-medium">
                          SKM: {formatNumber(item.saldoSKM || 0)}
                        </span>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Pengaturan SKT/SKM */}
      <SktSkmSettingsModal
        isOpen={isSktSkmModalOpen}
        onClose={() => setIsSktSkmModalOpen(false)}
        onConfigChanged={() => setSktSkmVersion(v => v + 1)}
      />

      {/* Modal Opsi Cetak Langsung & Export PDF Saldo */}
      {isExportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          onClick={() => setIsExportModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                  <Printer className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Cetak &amp; Export PDF Saldo</h3>
                  <p className="text-[11px] text-slate-500">Atur orientasi dan ukuran kertas sebelum mencetak</p>
                </div>
              </div>
              <button
                onClick={() => setIsExportModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Ringkasan Dokumen */}
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-0.5">
                <div className="font-semibold text-slate-800 truncate">
                  {isSnapshotMode
                    ? `Snapshot Saldo per ${formatTanggalIndo(snapshotDate)}`
                    : 'Saldo Persediaan Bahan Terkini'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {filterKomoditas === 'all' ? 'Semua Bahan' : filterKomoditas} &bull; {filteredItems.length} kode/grade &bull; Total{' '}
                  <span className="font-semibold text-slate-700 tabular-nums">{formatNumber(totalSaldo)} Kg</span>
                </div>
              </div>

              {/* Pilih Orientasi Kertas */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-2">
                  Orientasi Halaman
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPdfOrientation('portrait')}
                    className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      pdfOrientation === 'portrait'
                        ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/30'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div
                      className={`w-6 h-8 rounded border-2 shrink-0 flex flex-col justify-center gap-0.5 px-1 ${
                        pdfOrientation === 'portrait' ? 'border-blue-600 bg-white' : 'border-slate-300 bg-slate-50'
                      }`}
                    >
                      <span className="block h-0.5 bg-current opacity-40 rounded" />
                      <span className="block h-0.5 bg-current opacity-40 rounded" />
                      <span className="block h-0.5 bg-current opacity-40 rounded" />
                    </div>
                    <div>
                      <div className={`text-xs font-bold ${pdfOrientation === 'portrait' ? 'text-blue-800' : 'text-slate-800'}`}>
                        Portrait
                      </div>
                      <div className="text-[10.5px] text-slate-500">Tegak (Vertikal)</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPdfOrientation('landscape')}
                    className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      pdfOrientation === 'landscape'
                        ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/30'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div
                      className={`w-8 h-6 rounded border-2 shrink-0 flex flex-col justify-center gap-0.5 px-1 ${
                        pdfOrientation === 'landscape' ? 'border-blue-600 bg-white' : 'border-slate-300 bg-slate-50'
                      }`}
                    >
                      <span className="block h-0.5 bg-current opacity-40 rounded" />
                      <span className="block h-0.5 bg-current opacity-40 rounded" />
                    </div>
                    <div>
                      <div className={`text-xs font-bold ${pdfOrientation === 'landscape' ? 'text-blue-800' : 'text-slate-800'}`}>
                        Landscape
                      </div>
                      <div className="text-[10.5px] text-slate-500">Mendatar (Lebar)</div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Pilih Ukuran Kertas */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-2">
                  Ukuran Kertas
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPdfPaperSize('a4')}
                    className={`px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                      pdfPaperSize === 'a4'
                        ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/30'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className={`text-xs font-bold ${pdfPaperSize === 'a4' ? 'text-blue-800' : 'text-slate-800'}`}>
                      A4 Standar
                    </div>
                    <div className="text-[10.5px] text-slate-500">210 &times; 297 mm</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPdfPaperSize('f4')}
                    className={`px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                      pdfPaperSize === 'f4'
                        ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/30'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className={`text-xs font-bold ${pdfPaperSize === 'f4' ? 'text-blue-800' : 'text-slate-800'}`}>
                      F4 / Folio
                    </div>
                    <div className="text-[10.5px] text-slate-500">215 &times; 330 mm</div>
                  </button>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => handleExportPdf('download')}
                className="flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportPdf('print')}
                className="flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl text-white bg-blue-600 hover:bg-blue-700 shadow-xs transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Langsung</span>
              </button>
            </div>
          </div>
        </div>
      )}
        </div>
      )}
    </div>
  );
};
