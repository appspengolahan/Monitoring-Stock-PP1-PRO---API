import React, { useState, useMemo, useRef } from 'react';
import { BSPPData } from '../../types';
import {
  exportToPdf,
  PdfOrientation,
  PdfPaperSize,
  PdfChartImage,
  PdfKpiCard,
  svgElementToPngDataUrl
} from '../../services/pdfExport';
import { parseDateIndo } from '../../utils/dateUtils';
import { 
  Scale, 
  Download, 
  TrendingUp, 
  BarChart2, 
  Calendar,
  Layers,
  Info,
  RotateCcw,
  Activity,
  CloudSun,
  Flame,
  Thermometer,
  Printer,
  X,
  CheckSquare,
  Square,
  Tag
} from 'lucide-react';
import { BSPPTelemetryWidget } from './BSPPTelemetryWidget';
import { BSPPClimateAnalysis } from './BSPPClimateAnalysis';

interface BSPPPanelProps {
  bsppList: BSPPData[];
}

export const BSPPPanel: React.FC<BSPPPanelProps> = ({ bsppList }) => {
  const [activeBsppTab, setActiveBsppTab] = useState<'harian' | 'bulanan_iklim'>('harian');
  const [selectedBahanIndex, setSelectedBahanIndex] = useState<number>(0);
  const [filterJenis, setFilterJenis] = useState<string>('all');
  const [filterPeriod, setFilterPeriod] = useState<string>('bulan_berjalan');
  const [filterFrom, setFilterFrom] = useState<string>('');
  const [filterTo, setFilterTo] = useState<string>('');
  const [filterGranularity, setFilterGranularity] = useState<'bulan' | 'entri'>('bulan');
  const [showPointValues, setShowPointValues] = useState<boolean>(true);
  const [hoveredPoint, setHoveredPoint] = useState<{
    x: number;
    y: number;
    color: string;
    periodLabel: string;
    jenis: string;
    labelNetto: number;
    timbangUlang: number;
    selisihKg: number;
    pct: number;
    count?: number;
  } | null>(null);

  // Refs untuk menangkap SVG Grafik ke PDF / Cetak Langsung
  const trendSvgRef = useRef<SVGSVGElement | null>(null);
  const barSvgRef = useRef<SVGSVGElement | null>(null);

  // State Modal Opsi Cetak & Export PDF BSPP
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [pdfOrientation, setPdfOrientation] = useState<PdfOrientation>('landscape');
  const [pdfPaperSize, setPdfPaperSize] = useState<PdfPaperSize>('a4');
  const [includeKpi, setIncludeKpi] = useState<boolean>(true);
  const [includeTrendChart, setIncludeTrendChart] = useState<boolean>(true);
  const [includeBarChart, setIncludeBarChart] = useState<boolean>(true);
  const [includeTable, setIncludeTable] = useState<boolean>(true);

  const currentData = bsppList[selectedBahanIndex] || bsppList[0];
  const nameLower = (currentData?.nama || '').toLowerCase();
  const isBlend = nameLower.includes('blend');
  const isRajangI = (nameLower.includes('rajang i') && !nameLower.includes('rajang ii')) || nameLower.includes('rajang 1');
  const isRajangII = nameLower.includes('rajang ii') || (nameLower.includes('tembakau') && !isBlend && !isRajangI);
  const isTobacco = isBlend || isRajangI || isRajangII;

  const formatNumber = (n: number): string => {
    return Number(n).toLocaleString('id-ID', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    });
  };

  const formatPercent = (n: number): string => {
    return Number(n).toLocaleString('id-ID', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  };

  const formatTanggalIndo = (dateStr: string): string => {
    const d = parseDateIndo(dateStr);
    if (!d || isNaN(d.getTime())) return dateStr;
    const s = d.toLocaleDateString('id-ID', {
      timeZone: 'UTC',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };

  const formatTanggalPendek = (dateStr: string): string => {
    const d = parseDateIndo(dateStr);
    if (!d || isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('id-ID', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short'
    });
  };

  // Bulan berjalan / bulan terbaru yang tercatat pada data
  const latestMonthKey = useMemo(() => {
    if (!currentData || !currentData.entries || currentData.entries.length === 0) return '';
    let max = '';
    currentData.entries.forEach(e => {
      const ym = (e.tanggal || '').slice(0, 7);
      if (ym > max) max = ym;
    });
    return max;
  }, [currentData]);

  const formatMonthKey = (mKey: string): string => {
    const parts = mKey.split('-');
    if (parts.length === 2) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const d = new Date(Date.UTC(year, month, 1));
      const str = d.toLocaleDateString('id-ID', { timeZone: 'UTC', month: 'long', year: 'numeric' });
      return str.charAt(0).toUpperCase() + str.slice(1);
    }
    return mKey;
  };

  const latestMonthLabel = useMemo(() => {
    if (!latestMonthKey) return '';
    return formatMonthKey(latestMonthKey);
  }, [latestMonthKey]);

  // Daftar bulan yang tersedia di dataset aktif (terurut dari yang terbaru)
  const availableMonths = useMemo(() => {
    if (!currentData || !currentData.entries) return [];
    const set = new Set<string>();
    currentData.entries.forEach(e => {
      const ym = (e.tanggal || '').slice(0, 7);
      if (ym && ym.length === 7) set.add(ym);
    });
    return Array.from(set).sort().reverse();
  }, [currentData]);

  // Filter entries based on controls & periode bulan berjalan
  const filteredEntries = useMemo(() => {
    if (!currentData || !currentData.entries) return [];
    return currentData.entries.filter(e => {
      if (filterJenis !== 'all' && e.jenis !== filterJenis) return false;
      
      const itemDate = (e.tanggal || '').slice(0, 10);
      if (filterFrom || filterTo) {
        if (filterFrom && itemDate < filterFrom) return false;
        if (filterTo && itemDate > filterTo) return false;
      } else if (filterPeriod === 'bulan_berjalan' && latestMonthKey) {
        if ((e.tanggal || '').slice(0, 7) !== latestMonthKey) return false;
      } else if (filterPeriod.startsWith('month:')) {
        const targetMonth = filterPeriod.replace('month:', '');
        if ((e.tanggal || '').slice(0, 7) !== targetMonth) return false;
      }

      return true;
    });
  }, [currentData, filterJenis, filterFrom, filterTo, filterPeriod, latestMonthKey]);

  // Table entries sorted DESCENDING (paling atas menampilkan tanggal terbaru)
  const tableEntries = useMemo(() => {
    return [...filteredEntries].sort((a, b) => {
      const dateA = new Date(a.tanggal).getTime() || 0;
      const dateB = new Date(b.tanggal).getTime() || 0;
      return dateB - dateA;
    });
  }, [filteredEntries]);

  // Chronological entries ASCENDING (untuk grafik garis dan batang time-series dari kiri ke kanan)
  const chronologicalEntries = useMemo(() => {
    return [...filteredEntries].sort((a, b) => {
      const dateA = new Date(a.tanggal).getTime() || 0;
      const dateB = new Date(b.tanggal).getTime() || 0;
      return dateA - dateB;
    });
  }, [filteredEntries]);

  // Aggregate weighted statistics
  const stats = useMemo(() => {
    let sumLabel = 0;
    let sumTimbang = 0;
    let lebih = 0;
    let kurang = 0;
    let tanpa = 0;

    filteredEntries.forEach(e => {
      sumLabel += e.labelNetto || 0;
      sumTimbang += e.timbangUlang || 0;
      if (e.status.includes('Lebih')) lebih++;
      else if (e.status.includes('Kurang')) kurang++;
      else tanpa++;
    });

    const totalSelisihKg = isTobacco ? (sumTimbang - sumLabel) : (sumLabel - sumTimbang);
    const totalSelisihPersen = sumLabel > 0 ? (totalSelisihKg / sumLabel) * 100 : 0;

    return {
      count: filteredEntries.length,
      sumLabel,
      sumTimbang,
      totalSelisihKg,
      totalSelisihPersen,
      lebih,
      kurang,
      tanpa
    };
  }, [filteredEntries, isTobacco]);

  // Palette colors for distinct varieties (matching reference chart)
  const LINE_COLORS = [
    '#0284c7', // Sky Blue
    '#047857', // Emerald Green
    '#b91c1c', // Ruby Red
    '#7c3aed', // Purple Violet
    '#ea580c', // Orange
    '#0d9488', // Teal
    '#d97706', // Amber
    '#4338ca', // Indigo
    '#be185d'  // Pink
  ];

  // Distinct kinds present in the filtered set
  const presentJenisList = useMemo(() => {
    const set = new Set<string>();
    filteredEntries.forEach(e => {
      if (e.jenis) set.add(e.jenis);
    });
    return Array.from(set);
  }, [filteredEntries]);

  // Chronological ordered months (untuk mode 'bulan')
  const monthsKeys = useMemo(() => {
    const set = new Set<string>();
    filteredEntries.forEach(e => {
      const d = new Date(e.tanggal);
      if (!isNaN(d.getTime())) {
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        set.add(key);
      }
    });
    return Array.from(set).sort();
  }, [filteredEntries]);

  // Multi-line chart data (Per Bulan): for each month, calculate weighted selisih% per jenis
  const lineChartMonthlyData = useMemo(() => {
    const map: {
      [month: string]: {
        [jenis: string]: { sumLabel: number; sumTimbang: number; sumSelisih: number; count: number };
      };
    } = {};
    
    filteredEntries.forEach(e => {
      const d = new Date(e.tanggal);
      if (isNaN(d.getTime())) return;
      const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!map[mKey]) map[mKey] = {};
      if (!map[mKey][e.jenis]) {
        map[mKey][e.jenis] = { sumLabel: 0, sumTimbang: 0, sumSelisih: 0, count: 0 };
      }
      map[mKey][e.jenis].sumLabel += e.labelNetto || 0;
      map[mKey][e.jenis].sumTimbang += e.timbangUlang || 0;
      map[mKey][e.jenis].sumSelisih += isTobacco
        ? (e.timbangUlang - e.labelNetto)
        : (e.labelNetto - e.timbangUlang);
      map[mKey][e.jenis].count += 1;
    });

    return map;
  }, [filteredEntries, isTobacco]);

  // Monthly aggregated data for bar chart (Lebih vs Kurang Kg)
  const monthlyBarData = useMemo(() => {
    const map: { [month: string]: { label: string; lebihKg: number; kurangKg: number } } = {};
    
    filteredEntries.forEach(e => {
      const d = new Date(e.tanggal);
      if (isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
      if (!map[key]) {
        map[key] = { label, lebihKg: 0, kurangKg: 0 };
      }
      if (e.status.includes('Lebih')) {
        map[key].lebihKg += Math.abs(e.selisihKg);
      } else if (e.status.includes('Kurang')) {
        map[key].kurangKg += Math.abs(e.selisihKg);
      }
    });

    return monthsKeys.map(k => ({
      key: k,
      label: map[k]?.label || k,
      lebihKg: map[k]?.lebihKg || 0,
      kurangKg: map[k]?.kurangKg || 0
    }));
  }, [filteredEntries, monthsKeys]);

  // SVG Chart Geometry Constants (memberi ruang ekstra atas & kanan agar badge nilai titik & label sumbu X tidak terpotong)
  const SVG_WIDTH = 1000;
  const SVG_HEIGHT = 300;
  const PADDING = { top: 38, right: 48, bottom: 54, left: 66 };
  const CHART_W = SVG_WIDTH - PADDING.left - PADDING.right;
  const CHART_H = SVG_HEIGHT - PADDING.top - PADDING.bottom;

  // Max value for Bar Chart scaling (Dinamis antara mode bulan & mode entri)
  const maxBarKg = useMemo(() => {
    let max = 15;
    if (filterGranularity === 'bulan') {
      monthlyBarData.forEach(m => {
        if (m.lebihKg > max) max = m.lebihKg;
        if (m.kurangKg > max) max = m.kurangKg;
      });
      return Math.ceil(max * 1.15 / 20) * 20 || 20;
    } else {
      chronologicalEntries.forEach(e => {
        const absKg = Math.abs(e.selisihKg);
        if (absKg > max) max = absKg;
      });
      return Math.ceil(max * 1.15 / 5) * 5 || 15;
    }
  }, [filterGranularity, monthlyBarData, chronologicalEntries]);

  // Y-axis range for Trend Selisih % Line Chart (Dinamis antara mode bulan & mode entri)
  const yDomainTrend = useMemo(() => {
    let min = -0.5;
    let max = 0.5;

    if (filterGranularity === 'bulan') {
      monthsKeys.forEach(mKey => {
        const jMap = lineChartMonthlyData[mKey];
        if (jMap) {
          Object.keys(jMap).forEach(j => {
            const val = jMap[j];
            if (val.sumLabel > 0) {
              const pct = (val.sumSelisih / val.sumLabel) * 100;
              if (pct < min) min = pct;
              if (pct > max) max = pct;
            }
          });
        }
      });
    } else {
      chronologicalEntries.forEach(e => {
        if (e.selisihPersen < min) min = e.selisihPersen;
        if (e.selisihPersen > max) max = e.selisihPersen;
      });
    }

    // Add margin and round to nearest 0.2%
    const yMin = Math.floor((min - 0.2) * 5) / 5;
    const yMax = Math.ceil((max + 0.2) * 5) / 5;
    return { min: yMin, max: yMax };
  }, [filterGranularity, monthsKeys, lineChartMonthlyData, chronologicalEntries]);

  // Helpers to get (x, y) coordinates for line chart
  const getXForMonthIndex = (index: number, total: number) => {
    if (total <= 1) return PADDING.left + CHART_W / 2;
    return PADDING.left + (index / (total - 1)) * CHART_W;
  };

  const getXForEntryIndex = (index: number, total: number) => {
    if (total <= 1) return PADDING.left + CHART_W / 2;
    return PADDING.left + (index / (total - 1)) * CHART_W;
  };

  const getYForPercent = (pct: number) => {
    const range = yDomainTrend.max - yDomainTrend.min || 1;
    const normalized = (pct - yDomainTrend.min) / range;
    return PADDING.top + CHART_H - normalized * CHART_H;
  };

  // Generate tick marks for Line Chart Y-axis
  const yTicksTrend = useMemo(() => {
    const ticks: number[] = [];
    const step = 0.2; // 0.20% increments
    for (let v = yDomainTrend.min; v <= yDomainTrend.max + 0.001; v += step) {
      ticks.push(Number(v.toFixed(2)));
    }
    return ticks;
  }, [yDomainTrend]);

  // Y-axis ticks for Bar Chart (Kg)
  const yTicksBar = useMemo(() => {
    const step = maxBarKg / 5;
    return [0, step * 1, step * 2, step * 3, step * 4, maxBarKg];
  }, [maxBarKg]);

  // X-axis sampled ticks for 'entri' mode to prevent label collisions
  const entryXAxisTicks = useMemo(() => {
    const count = chronologicalEntries.length;
    if (count === 0) return [];
    if (count <= 10) {
      return chronologicalEntries.map((e, idx) => ({
        idx,
        x: getXForEntryIndex(idx, count),
        label: formatTanggalPendek(e.tanggal)
      }));
    }
    const ticks: { idx: number; x: number; label: string }[] = [];
    const stepCount = 8;
    for (let i = 0; i < stepCount; i++) {
      const idx = Math.min(count - 1, Math.round((i * (count - 1)) / (stepCount - 1)));
      if (!ticks.some(t => t.idx === idx)) {
        ticks.push({
          idx,
          x: getXForEntryIndex(idx, count),
          label: formatTanggalPendek(chronologicalEntries[idx].tanggal)
        });
      }
    }
    return ticks;
  }, [chronologicalEntries]);

  // If user has no access to any BSPP commodities
  if (!currentData || bsppList.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-8 sm:p-12 text-center max-w-2xl mx-auto my-6 animate-in fade-in">
        <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200/80 flex items-center justify-center mx-auto mb-4">
          <Scale className="w-7 h-7" />
        </div>
        <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-1">
          Akses BSPP Dibatasi
        </h3>
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-md mx-auto mb-4">
          Akun Anda memiliki izin khusus bahan baku tertentu. Modul Bukti Selisih Persediaan (BSPP) saat ini mencakup komoditas <span className="font-semibold text-slate-800">Cengkeh</span>, <span className="font-semibold text-slate-800">Tembakau &amp; Krosok (Rajang II)</span>, <span className="font-semibold text-slate-800">Tembakau Blend</span>, dan <span className="font-semibold text-slate-800">Tembakau &amp; Krosok (Rajang I)</span>.
        </p>
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
          <Info className="w-3.5 h-3.5 text-slate-500" />
          <span>Hubungi Site Engineer / Lead Dev untuk penambahan wewenang audit BSPP</span>
        </div>
      </div>
    );
  }

  const canExportCharts = activeBsppTab === 'harian' && filteredEntries.length > 0;
  const hasAnyExportSection =
    includeKpi ||
    (canExportCharts && includeTrendChart) ||
    (canExportCharts && includeBarChart) ||
    includeTable;

  // Export PDF / Cetak Langsung Handler dengan Pilihan Bagian Laporan, Grafik, Orientasi & Ukuran Kertas
  const handleRunExport = async (action: 'download' | 'print') => {
    if (!hasAnyExportSection || isExporting) return;
    setIsExporting(true);
    setHoveredPoint(null);

    try {
      const periodLabel = filterPeriod === 'bulan_berjalan'
        ? `Bulan Berjalan (${latestMonthLabel})`
        : filterPeriod.startsWith('month:')
          ? formatMonthKey(filterPeriod.replace('month:', ''))
          : filterFrom || filterTo
            ? `${filterFrom || 'Awal'} s/d ${filterTo || 'Sekarang'}`
            : 'Semua Periode';

      const kpiCards: PdfKpiCard[] | undefined = includeKpi
        ? [
            { label: 'Jumlah Data', value: `${stats.count} entri` },
            { label: 'Selisih Bobot (Kg)', value: `${formatNumber(stats.totalSelisihKg)} Kg` },
            { label: 'Selisih (%)', value: `${formatPercent(stats.totalSelisihPersen)}%` },
            {
              label: 'Lebih / Kurang / Tanpa',
              value: `${stats.lebih} / ${stats.kurang} / ${stats.tanpa}`
            }
          ]
        : undefined;

      const charts: PdfChartImage[] = [];

      if (canExportCharts && includeTrendChart && trendSvgRef.current) {
        try {
          const dataUrl = await svgElementToPngDataUrl(trendSvgRef.current, 1800, 540);
          charts.push({
            title: `Tren Selisih (%) — ${filterGranularity === 'bulan' ? 'rata-rata per bulan' : 'per entri transaksi'}`,
            subtitle:
              filterGranularity === 'bulan'
                ? 'Titik grafik menghitung rata-rata tertimbang selisih bobot tiap bulan'
                : 'Titik grafik memetakan deviasi persentase tiap lembar bukti timbang',
            legend: presentJenisList.map((jenis, idx) => ({
              label: jenis,
              color: LINE_COLORS[idx % LINE_COLORS.length]
            })),
            dataUrl,
            aspectRatio: SVG_WIDTH / SVG_HEIGHT
          });
        } catch (err) {
          console.warn('Gagal menangkap Grafik Tren Selisih:', err);
        }
      }

      if (canExportCharts && includeBarChart && barSvgRef.current) {
        try {
          const dataUrl = await svgElementToPngDataUrl(barSvgRef.current, 1800, 540);
          charts.push({
            title: `Perbandingan Total BSPP Lebih vs Kurang ${filterGranularity === 'bulan' ? 'per Bulan (Kg)' : 'per Entri Transaksi (Kg)'}`,
            subtitle:
              filterGranularity === 'bulan'
                ? 'Perbandingan akumulasi berat lebih (hijau) vs susut kurang (merah) per bulan'
                : 'Perbandingan bobot transaksi selisih lebih (hijau) vs susut kurang (merah) per entri',
            legend: [
              { label: 'BSPP Lebih (Kg)', color: '#047857' },
              { label: 'BSPP Kurang (Kg)', color: '#b91c1c' }
            ],
            dataUrl,
            aspectRatio: SVG_WIDTH / SVG_HEIGHT
          });
        } catch (err) {
          console.warn('Gagal menangkap Grafik Perbandingan:', err);
        }
      }

      const head = ['Tanggal', 'Jenis', 'Label Netto (Kg)', 'Timbang Ulang (Kg)', 'Selisih (Kg)', 'Selisih (%)', 'Status'];
      const body = includeTable
        ? tableEntries.map(e => [
            formatTanggalIndo(e.tanggal),
            e.jenis,
            formatNumber(e.labelNetto),
            formatNumber(e.timbangUlang),
            formatNumber(e.selisihKg),
            `${formatPercent(e.selisihPersen)}%`,
            e.status
          ])
        : [];

      setIsExportModalOpen(false);
      exportToPdf({
        title: `Rekap BSPP (Bukti Selisih Persediaan) - ${currentData.nama}`,
        infoLines: [
          `Komoditas: ${currentData.nama} | Jenis: ${filterJenis === 'all' ? 'Semua Jenis' : filterJenis}`,
          `Periode: ${periodLabel} | Granularitas: ${filterGranularity === 'bulan' ? 'Per Bulan' : 'Per Entri'}`
        ],
        kpiCards,
        charts: charts.length > 0 ? charts : undefined,
        includeTable,
        tableTitle: includeTable ? `Rincian Transaksi BSPP (${tableEntries.length} entri)` : undefined,
        head,
        body,
        rightAlignColumnIndices: [2, 3, 4, 5],
        action,
        orientation: pdfOrientation,
        paperSize: pdfPaperSize,
        fileName: `BSPP_${currentData.nama.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}_${pdfOrientation === 'portrait' ? 'Portrait' : 'Landscape'}`
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
      {/* Header bar */}
      <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 uppercase tracking-wider mb-1">
            <Scale className="w-4 h-4" />
            <span>Audit Bukti Selisih Persediaan</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
            BSPP (Bukti Selisih Persediaan) — {currentData.nama}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Laporan komparasi berat karung vendor vs timbang ulang gudang penerimaan secara real-time
          </p>
        </div>

        <button
          onClick={() => setIsExportModalOpen(true)}
          disabled={tableEntries.length === 0}
          className="flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 transition-colors shrink-0 shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          title="Pilih bagian laporan (KPI, Grafik, Tabel), orientasi, ukuran kertas, lalu Cetak Langsung atau Download PDF"
        >
          <Printer className="w-4 h-4" />
          <span>Cetak / Export PDF</span>
        </button>
      </div>

      {/* Navigation Sub-Tabs: Skenario 1 (Harian + Live Telemetri) vs Skenario 2 (Analisis Bulanan vs Suhu Ruang) */}
      <div className="flex border-b border-slate-200 bg-slate-50/90 px-4 sm:px-6 gap-2 sm:gap-4 overflow-x-auto select-none">
        <button
          type="button"
          onClick={() => setActiveBsppTab('harian')}
          className={`py-3 px-1 border-b-2 font-semibold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            activeBsppTab === 'harian'
              ? 'border-blue-600 text-blue-700 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Activity className="w-4 h-4 text-blue-600" />
          <span>1. Analisis Harian &amp; Live Telemetri Wagir</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveBsppTab('bulanan_iklim')}
          className={`py-3 px-1 border-b-2 font-semibold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            activeBsppTab === 'bulanan_iklim'
              ? 'border-amber-600 text-amber-700 font-bold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <CloudSun className="w-4 h-4 text-amber-600" />
          <span>
            {isBlend ? '2. Analisis Bulanan & Suhu Proses Blend (DHP & Master)' :
             isRajangI ? '2. Analisis Bulanan & Suhu Gudang Rajang I' :
             isRajangII ? '2. Analisis Bulanan & Korelasi Suhu Ruang (Lt 2 vs Susut)' :
             '2. Analisis Bulanan & Iklim Makro Wagir'}
          </span>
        </button>
      </div>

      {activeBsppTab === 'bulanan_iklim' ? (
        <div className="p-4 sm:p-6 bg-slate-50/30">
          <BSPPClimateAnalysis 
            currentData={currentData} 
            filterJenis={filterJenis} 
          />
        </div>
      ) : (
        <>
          {/* Skenario 1: Widget Live Telemetri Wagir & Suhu Ruangan (Sheet Mecah L7, L8, L58) */}
          <div className="p-4 sm:p-5 pb-0 bg-slate-50/30">
            <BSPPTelemetryWidget 
              currentKomoditas={currentData.nama} 
              roomTemperature={currentData.roomTemperature} 
            />
          </div>

          {/* Control Filter Bar - Complete with Period & Date Range Selection */}
          <div className="px-4 py-3 sm:px-5 sm:py-3 bg-slate-50/70 border-b border-slate-200 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 text-xs">
          {/* Bahan Selector */}
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600 whitespace-nowrap text-[11px]">Bahan:</span>
            <select
              value={selectedBahanIndex}
              onChange={e => {
                setSelectedBahanIndex(Number(e.target.value));
                setFilterJenis('all');
              }}
              className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium text-slate-800 shadow-2xs focus:ring-1 focus:ring-blue-500 focus:outline-hidden"
            >
              {bsppList.map((b, idx) => (
                <option key={b.nama} value={idx}>
                  {b.nama}
                </option>
              ))}
            </select>
          </div>

          {/* Jenis Selector */}
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600 whitespace-nowrap text-[11px]">Jenis:</span>
            <select
              value={filterJenis}
              onChange={e => setFilterJenis(e.target.value)}
              className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium text-slate-800 shadow-2xs focus:ring-1 focus:ring-blue-500 focus:outline-hidden max-w-[180px] truncate"
            >
              <option value="all">Semua jenis</option>
              {currentData.jenisList.map(j => (
                <option key={j} value={j}>
                  {j}
                </option>
              ))}
            </select>
          </div>

          {/* Grafik Selector (Per Bulan / Per Entri) */}
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600 whitespace-nowrap text-[11px]">Grafik:</span>
            <select
              value={filterGranularity}
              onChange={e => setFilterGranularity(e.target.value as 'bulan' | 'entri')}
              className="bg-white border border-blue-300 font-bold text-blue-800 rounded-lg px-2.5 py-1.5 shadow-2xs focus:ring-1 focus:ring-blue-500 focus:outline-hidden cursor-pointer"
            >
              <option value="bulan">Per bulan</option>
              <option value="entri">Per entri</option>
            </select>
          </div>

          {/* Periode BSPP Dropdown */}
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600 whitespace-nowrap text-[11px]">Periode:</span>
            <select
              value={filterPeriod}
              onChange={e => {
                const val = e.target.value;
                setFilterPeriod(val);
                if (val !== 'custom') {
                  setFilterFrom('');
                  setFilterTo('');
                }
              }}
              className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium text-slate-800 shadow-2xs focus:ring-1 focus:ring-blue-500 focus:outline-hidden"
            >
              <option value="bulan_berjalan">Bulan Berjalan {latestMonthLabel ? `(${latestMonthLabel})` : ''}</option>
              {availableMonths
                .filter(m => m !== latestMonthKey)
                .map(m => (
                  <option key={m} value={`month:${m}`}>
                    {formatMonthKey(m)}
                  </option>
                ))}
              <option value="semua">Semua Periode</option>
              <option value="custom">Pilih Rentang Tanggal</option>
            </select>
          </div>

          {/* Dari Tanggal */}
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600 whitespace-nowrap text-[11px]">Dari:</span>
            <input
              type="date"
              value={filterFrom}
              onChange={e => {
                setFilterFrom(e.target.value);
                setFilterPeriod('custom');
              }}
              className="bg-white border border-slate-300 rounded-lg px-2 py-1 text-slate-700 shadow-2xs focus:ring-1 focus:ring-blue-500 focus:outline-hidden text-xs"
            />
          </div>

          {/* Sampai Tanggal */}
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600 whitespace-nowrap text-[11px]">Sampai:</span>
            <input
              type="date"
              value={filterTo}
              onChange={e => {
                setFilterTo(e.target.value);
                setFilterPeriod('custom');
              }}
              className="bg-white border border-slate-300 rounded-lg px-2 py-1 text-slate-700 shadow-2xs focus:ring-1 focus:ring-blue-500 focus:outline-hidden text-xs"
            />
          </div>

          {/* Tombol Cepat Kembali ke Bulan Berjalan */}
          {(filterPeriod !== 'bulan_berjalan' || filterFrom || filterTo || filterJenis !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setFilterPeriod('bulan_berjalan');
                setFilterFrom('');
                setFilterTo('');
                setFilterJenis('all');
              }}
              className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:text-blue-900 underline font-semibold cursor-pointer whitespace-nowrap py-1"
              title="Kembalikan ke tampilan data bulan berjalan"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Bulan Berjalan</span>
            </button>
          )}

          {/* Status Badge Sejajar di Baris Filter (Tidak memakan baris sendiri) */}
          <div className="flex items-center gap-2 shrink-0 select-none ml-auto">
            {filterPeriod === 'bulan_berjalan' && latestMonthLabel ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-900 border border-blue-200 font-semibold text-[11px] shadow-2xs">
                <span>⚡ {latestMonthLabel}</span>
                <span className="font-mono text-blue-700 font-bold">({filteredEntries.length} entri)</span>
              </span>
            ) : filterPeriod.startsWith('month:') ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-900 border border-blue-200 font-semibold text-[11px] shadow-2xs">
                <span>📅 {formatMonthKey(filterPeriod.replace('month:', ''))}</span>
                <span className="font-mono text-blue-700 font-bold">({filteredEntries.length} entri)</span>
              </span>
            ) : filterFrom || filterTo ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-900 border border-indigo-200 font-semibold text-[11px] shadow-2xs">
                <span>📅 {filterFrom || 'Awal'} s/d {filterTo || 'Sekarang'}</span>
                <span className="font-mono text-indigo-700 font-bold">({filteredEntries.length} entri)</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white text-slate-800 border border-slate-200 font-semibold text-[11px] shadow-2xs">
                <span>🌐 Semua Periode</span>
                <span className="font-mono text-slate-700 font-bold">({filteredEntries.length} entri)</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 4 Summary Stat Boxes */}
      <div className="px-4 py-2.5 sm:px-5 sm:py-3 bg-slate-50/40 border-b border-slate-200">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Card 1: Jumlah data */}
          <div className="bg-white px-3 py-2 rounded-lg border border-slate-200 shadow-2xs">
            <span className="text-[10.5px] font-semibold text-slate-600 block">
              Jumlah data
            </span>
            <span className="text-base sm:text-lg font-bold text-slate-900 font-mono tabular-nums leading-tight">
              {stats.count}
            </span>
          </div>

          {/* Card 2: Selisih Bobot (Kg) */}
          <div className="bg-white px-3 py-2 rounded-lg border border-slate-200 shadow-2xs">
            <span className="text-[10.5px] font-semibold text-slate-600 block">
              Selisih Bobot (Kg)
            </span>
            <span className="text-base sm:text-lg font-bold text-slate-900 font-mono tabular-nums leading-tight">
              {formatNumber(stats.totalSelisihKg)} <span className="text-[10px] font-normal text-slate-500">Kg</span>
            </span>
          </div>

          {/* Card 3: Selisih (%) */}
          <div className="bg-white px-3 py-2 rounded-lg border border-slate-200 shadow-2xs">
            <span className="text-[10.5px] font-semibold text-slate-600 block">
              Selisih (%)
            </span>
            <span className="text-base sm:text-lg font-bold text-slate-900 font-mono tabular-nums leading-tight">
              {formatPercent(stats.totalSelisihPersen)}%
            </span>
          </div>

          {/* Card 4: Selisih Lebih / Kurang / Tanpa */}
          <div className="bg-white px-3 py-2 rounded-lg border border-slate-200 shadow-2xs">
            <span className="text-[10.5px] font-semibold text-slate-600 block">
              Selisih Lebih / Kurang / Tanpa
            </span>
            <div className="text-base sm:text-lg font-bold text-slate-900 font-mono tabular-nums leading-tight">
              <span>{stats.lebih}</span>
              <span className="text-slate-400 font-light mx-1">/</span>
              <span>{stats.kurang}</span>
              <span className="text-slate-400 font-light mx-1">/</span>
              <span>{stats.tanpa}</span>
            </div>
          </div>
        </div>
      </div>

      {/* GRAFIK 1: Tren Selisih (%) (Dinamis: Per Bulan ATAU Per Entri) */}
      <div className="p-4 sm:p-6 border-b border-slate-200 bg-white">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-800">
              Tren Selisih (%) — {filterGranularity === 'bulan' ? 'rata-rata per bulan' : 'per entri transaksi'}
            </h3>
            <p className="text-[11px] text-slate-500">
              {filterGranularity === 'bulan' 
                ? 'Titik grafik menghitung rata-rata tertimbang selisih bobot tiap bulan'
                : 'Titik grafik memetakan deviasi persentase tiap lembar bukti timbang'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Toggle Label Nilai Titik */}
            <button
              type="button"
              onClick={() => setShowPointValues(v => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                showPointValues
                  ? 'bg-sky-50 text-sky-800 border-sky-200'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
              title="Tampilkan atau sembunyikan angka nilai pada setiap titik grafik"
            >
              <Tag className="w-3 h-3" />
              <span>Nilai Titik: {showPointValues ? 'Aktif' : 'Sembunyi'}</span>
            </button>

            {/* Legend Badges for varieties */}
            {presentJenisList.map((jenis, jIdx) => {
              const color = LINE_COLORS[jIdx % LINE_COLORS.length];
              return (
                <div key={jenis} className="flex items-center gap-1.5 text-xs text-slate-700 font-medium">
                  <span
                    className="w-3 h-3 rounded-xs border-2 bg-white dark:bg-slate-900"
                    style={{ borderColor: color }}
                  ></span>
                  <span className="truncate max-w-[160px]">{jenis}</span>
                </div>
              );
            })}
          </div>
        </div>

        {(filterGranularity === 'bulan' ? monthsKeys.length === 0 : chronologicalEntries.length === 0) ? (
          <div className="h-64 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
            Tidak ada data tren untuk filter terpilih
          </div>
        ) : (
          <div
            className="relative overflow-x-auto"
            onMouseLeave={() => setHoveredPoint(null)}
          >
            <div className="min-w-[700px] select-none relative">
              {/* Interactive Hover Tooltip Card (referensi gambar 2) */}
              {hoveredPoint && (
                <div
                  className="pointer-events-none absolute z-20 w-56 bg-white/98 rounded-xl border border-slate-200 shadow-lg p-3 text-xs transition-all duration-100"
                  style={{
                    left: `${Math.min(78, Math.max(12, (hoveredPoint.x / SVG_WIDTH) * 100))}%`,
                    top: `${Math.max(4, ((hoveredPoint.y - 12) / SVG_HEIGHT) * 100)}%`,
                    transform: 'translate(-50%, -105%)'
                  }}
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-100">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: hoveredPoint.color }}
                      />
                      <span className="font-bold text-slate-900 truncate">{hoveredPoint.periodLabel}</span>
                    </div>
                    <span
                      className="px-1.5 py-0.5 rounded-md text-[10.5px] font-bold font-mono shrink-0"
                      style={{
                        backgroundColor: `${hoveredPoint.color}18`,
                        color: hoveredPoint.color
                      }}
                    >
                      {formatPercent(hoveredPoint.pct)}%
                    </span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-700 truncate mb-1.5">
                    {hoveredPoint.jenis}
                  </div>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Label Netto:</span>
                      <span className="font-mono font-semibold text-slate-800">{formatNumber(hoveredPoint.labelNetto)} Kg</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Timbang Ulang:</span>
                      <span className="font-mono font-semibold text-emerald-700">{formatNumber(hoveredPoint.timbangUlang)} Kg</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Selisih Bobot:</span>
                      <span className={`font-mono font-bold ${hoveredPoint.selisihKg < 0 ? 'text-rose-700' : hoveredPoint.selisihKg > 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                        {hoveredPoint.selisihKg > 0 ? '+' : ''}{formatNumber(hoveredPoint.selisihKg)} Kg
                      </span>
                    </div>
                    {hoveredPoint.count !== undefined && (
                      <div className="flex justify-between gap-2 pt-1 border-t border-slate-100">
                        <span className="text-slate-500">Jumlah Entri:</span>
                        <span className="font-mono font-bold text-blue-700">{hoveredPoint.count} transaksi</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <svg
                ref={trendSvgRef}
                viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                className="w-full h-auto overflow-visible font-sans"
              >
                <defs>
                  {presentJenisList.length === 1 && (
                    <linearGradient id="bsppTrendAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={LINE_COLORS[0]} stopOpacity="0.18" />
                      <stop offset="100%" stopColor={LINE_COLORS[0]} stopOpacity="0.01" />
                    </linearGradient>
                  )}
                </defs>

                {/* Horizontal Grid lines and Y-axis Labels */}
                {yTicksTrend.map((tickVal) => {
                  const y = getYForPercent(tickVal);
                  const isZero = Math.abs(tickVal) < 0.001;
                  return (
                    <g key={tickVal}>
                      <line
                        x1={PADDING.left}
                        y1={y}
                        x2={SVG_WIDTH - PADDING.right}
                        y2={y}
                        stroke={isZero ? '#94a3b8' : '#e2e8f0'}
                        strokeWidth={isZero ? '1.5' : '1'}
                        strokeDasharray={isZero ? undefined : '3,3'}
                      />
                      <text
                        x={PADDING.left - 10}
                        y={y + 3.5}
                        textAnchor="end"
                        fill="#64748b"
                        fontSize="10"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {formatPercent(tickVal)}%
                      </text>
                    </g>
                  );
                })}

                {/* Y-axis Title */}
                <text
                  transform="rotate(-90)"
                  x={-(PADDING.top + CHART_H / 2)}
                  y={16}
                  textAnchor="middle"
                  fill="#475569"
                  fontSize="11"
                  fontWeight="600"
                  fontFamily="Inter, Arial, sans-serif"
                >
                  Selisih %
                </text>

                {/* Vertical Guidelines and X-axis Labels */}
                {filterGranularity === 'bulan' ? (
                  monthsKeys.map((mKey, idx) => {
                    const x = getXForMonthIndex(idx, monthsKeys.length);
                    const d = new Date(mKey + '-01');
                    const label = !isNaN(d.getTime())
                      ? d.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })
                      : mKey;

                    return (
                      <g key={mKey}>
                        <line
                          x1={x}
                          y1={PADDING.top}
                          x2={x}
                          y2={PADDING.top + CHART_H}
                          stroke="#f1f5f9"
                          strokeWidth="1"
                        />
                        <text
                          x={x}
                          y={PADDING.top + CHART_H + 20}
                          textAnchor="middle"
                          transform={`rotate(-35 ${x} ${PADDING.top + CHART_H + 20})`}
                          fill="#64748b"
                          fontSize="10"
                          fontWeight="500"
                          fontFamily="Inter, Arial, sans-serif"
                        >
                          {label}
                        </text>
                      </g>
                    );
                  })
                ) : (
                  entryXAxisTicks.map((tick) => (
                    <g key={tick.idx}>
                      <line
                        x1={tick.x}
                        y1={PADDING.top}
                        x2={tick.x}
                        y2={PADDING.top + CHART_H}
                        stroke="#f1f5f9"
                        strokeWidth="1"
                      />
                      <text
                        x={tick.x}
                        y={PADDING.top + CHART_H + 20}
                        textAnchor="middle"
                        transform={`rotate(-35 ${tick.x} ${PADDING.top + CHART_H + 20})`}
                        fill="#64748b"
                        fontSize="10"
                        fontWeight="500"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {tick.label}
                      </text>
                    </g>
                  ))
                )}

                {/* Vertical hover guide line (ignored in PDF export) */}
                {hoveredPoint && (
                  <line
                    data-export-ignore="true"
                    x1={hoveredPoint.x}
                    y1={hoveredPoint.y}
                    x2={hoveredPoint.x}
                    y2={PADDING.top + CHART_H}
                    stroke={hoveredPoint.color}
                    strokeWidth="1.5"
                    strokeDasharray="3,3"
                    opacity="0.7"
                  />
                )}

                {/* Series Lines, Area Fill & Value Badges for Each Jenis */}
                {(() => {
                  // Pre-build series points so we can stagger overlapping value badges cleanly across series
                  const builtSeries = presentJenisList.map((jenis, jIdx) => {
                    const color = LINE_COLORS[jIdx % LINE_COLORS.length];
                    const points: {
                      x: number;
                      y: number;
                      pct: number;
                      periodLabel: string;
                      labelNetto: number;
                      timbangUlang: number;
                      selisihKg: number;
                      count?: number;
                      tooltipText: string;
                    }[] = [];

                    if (filterGranularity === 'bulan') {
                      monthsKeys.forEach((mKey, idx) => {
                        const jData = lineChartMonthlyData[mKey]?.[jenis];
                        if (jData && jData.sumLabel > 0) {
                          const pct = (jData.sumSelisih / jData.sumLabel) * 100;
                          const x = getXForMonthIndex(idx, monthsKeys.length);
                          const y = getYForPercent(pct);
                          const pLabel = formatMonthKey(mKey);
                          points.push({
                            x,
                            y,
                            pct,
                            periodLabel: pLabel,
                            labelNetto: jData.sumLabel,
                            timbangUlang: jData.sumTimbang,
                            selisihKg: jData.sumSelisih,
                            count: jData.count,
                            tooltipText: `${jenis} (${pLabel}): ${formatPercent(pct)}%`
                          });
                        }
                      });
                    } else {
                      chronologicalEntries.forEach((e, idx) => {
                        if (e.jenis === jenis) {
                          const x = getXForEntryIndex(idx, chronologicalEntries.length);
                          const y = getYForPercent(e.selisihPersen);
                          const pLabel = formatTanggalIndo(e.tanggal);
                          points.push({
                            x,
                            y,
                            pct: e.selisihPersen,
                            periodLabel: pLabel,
                            labelNetto: e.labelNetto,
                            timbangUlang: e.timbangUlang,
                            selisihKg: e.selisihKg,
                            tooltipText: `${jenis} [${pLabel}]: Netto ${formatNumber(e.labelNetto)} Kg -> Selisih ${formatPercent(e.selisihPersen)}%`
                          });
                        }
                      });
                    }

                    return { jenis, jIdx, color, points };
                  });

                  // Track placed badge rects to prevent label collisions on dense/multi-series views
                  const placedBadges: { x: number; y: number }[] = [];

                  return builtSeries.map(({ jenis, jIdx, color, points }) => {
                    if (points.length === 0) return null;

                    // Build smooth curve path
                    let dPath = `M ${points[0].x} ${points[0].y}`;
                    if (points.length > 1) {
                      for (let i = 0; i < points.length - 1; i++) {
                        const p0 = points[i === 0 ? 0 : i - 1];
                        const p1 = points[i];
                        const p2 = points[i + 1];
                        const p3 = points[i + 2 < points.length ? i + 2 : points.length - 1];

                        const cp1x = p1.x + (p2.x - p0.x) / 6;
                        const cp1y = p1.y + (p2.y - p0.y) / 6;
                        const cp2x = p2.x - (p3.x - p1.x) / 6;
                        const cp2y = p2.y - (p3.y - p1.y) / 6;

                        dPath += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
                      }
                    }

                    // Area gradient path for single-series mode (matching reference image 2)
                    const baseY = PADDING.top + CHART_H;
                    const areaPath =
                      presentJenisList.length === 1 && points.length > 1
                        ? `${dPath} L ${points[points.length - 1].x} ${baseY} L ${points[0].x} ${baseY} Z`
                        : '';

                    // Determine which indices should display value badges in 'entri' mode if very dense
                    const maxEntriBadges = 12;
                    const entriStep = points.length > 20 ? Math.ceil(points.length / maxEntriBadges) : 1;

                    return (
                      <g key={jenis}>
                        {areaPath && (
                          <path d={areaPath} fill="url(#bsppTrendAreaGrad)" stroke="none" />
                        )}

                        {points.length > 1 && (
                          <path
                            d={dPath}
                            fill="none"
                            stroke={color}
                            strokeWidth={filterGranularity === 'bulan' ? '2.5' : '1.8'}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}

                        {points.map((pt, pIdx) => {
                          const isHovered =
                            hoveredPoint &&
                            Math.abs(hoveredPoint.x - pt.x) < 1 &&
                            Math.abs(hoveredPoint.y - pt.y) < 1 &&
                            hoveredPoint.jenis === jenis;

                          const shouldConsiderBadge =
                            showPointValues &&
                            (filterGranularity === 'bulan'
                              ? presentJenisList.length <= 5
                              : pIdx === 0 || pIdx === points.length - 1 || pIdx % entriStep === 0);

                          let badgeY: number | null = null;
                          if (shouldConsiderBadge) {
                            const preferredAbove = pt.y - 22;
                            const preferredBelow = pt.y + 10;
                            const candidates = [preferredAbove, preferredBelow, pt.y - 40, pt.y + 28];
                            for (const cy of candidates) {
                              const clampedY = Math.max(4, Math.min(PADDING.top + CHART_H - 18, cy));
                              const overlaps = placedBadges.some(
                                b => Math.abs(b.x - pt.x) < 48 && Math.abs(b.y - clampedY) < 18
                              );
                              if (!overlaps) {
                                badgeY = clampedY;
                                placedBadges.push({ x: pt.x, y: clampedY });
                                break;
                              }
                            }
                          }

                          const valueText = `${formatPercent(pt.pct)}%`;
                          const badgeWidth = Math.max(44, valueText.length * 6.5 + 12);
                          const badgeHeight = 17;
                          const badgeX = Math.max(
                            PADDING.left + 2,
                            Math.min(SVG_WIDTH - PADDING.right - badgeWidth + 20, pt.x - badgeWidth / 2)
                          );

                          return (
                            <g
                              key={`${jIdx}-${pIdx}`}
                              className="cursor-pointer"
                              onMouseEnter={() =>
                                setHoveredPoint({
                                  x: pt.x,
                                  y: pt.y,
                                  color,
                                  periodLabel: pt.periodLabel,
                                  jenis,
                                  labelNetto: pt.labelNetto,
                                  timbangUlang: pt.timbangUlang,
                                  selisihKg: pt.selisihKg,
                                  pct: pt.pct,
                                  count: pt.count
                                })
                              }
                            >
                              {/* Rounded Value Pill Badge on Point (referensi gambar 2) */}
                              {badgeY !== null && (
                                <g>
                                  <rect
                                    x={badgeX}
                                    y={badgeY}
                                    width={badgeWidth}
                                    height={badgeHeight}
                                    rx="5"
                                    ry="5"
                                    fill={isHovered ? color : '#ffffff'}
                                    stroke={color}
                                    strokeOpacity={isHovered ? '1' : '0.45'}
                                    strokeWidth="1"
                                  />
                                  <text
                                    x={badgeX + badgeWidth / 2}
                                    y={badgeY + 11.8}
                                    textAnchor="middle"
                                    fill={isHovered ? '#ffffff' : presentJenisList.length === 1 ? '#0f172a' : color}
                                    fontSize="9.5"
                                    fontWeight="700"
                                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                                  >
                                    {valueText}
                                  </text>
                                </g>
                              )}

                              {/* Outer Halo when hovered */}
                              {isHovered && (
                                <circle
                                  data-export-ignore="true"
                                  cx={pt.x}
                                  cy={pt.y}
                                  r={8}
                                  fill={color}
                                  fillOpacity="0.18"
                                />
                              )}

                              {/* Node Circle */}
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={isHovered ? 5.5 : filterGranularity === 'bulan' ? 4.5 : 3.2}
                                fill={isHovered ? color : '#ffffff'}
                                stroke={color}
                                strokeWidth={filterGranularity === 'bulan' ? 2.5 : 1.8}
                              >
                                <title>{pt.tooltipText}</title>
                              </circle>
                            </g>
                          );
                        })}
                      </g>
                    );
                  });
                })()}
              </svg>
            </div>
          </div>
        )}
      </div>

      {/* GRAFIK 2: Perbandingan Total BSPP Lebih vs Kurang (Dinamis: Per Bulan ATAU Per Entri) */}
      <div className="p-4 sm:p-6 border-b border-slate-200 bg-white">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-800">
              Perbandingan Total BSPP Lebih vs Kurang {filterGranularity === 'bulan' ? 'per Bulan (Kg)' : 'per Entri Transaksi (Kg)'}
            </h3>
            <p className="text-[11px] text-slate-500">
              {filterGranularity === 'bulan' 
                ? 'Perbandingan akumulasi berat lebih (hijau) vs susut kurang (merah) per bulan'
                : 'Perbandingan bobot transaksi selisih lebih (hijau) vs susut kurang (merah) per entri'}
            </p>
          </div>

          {/* Bar Legend */}
          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-slate-700">
              <span className="w-3.5 h-3 rounded-xs bg-[#047857]"></span> BSPP Lebih (Kg)
            </span>
            <span className="flex items-center gap-1.5 font-medium text-slate-700">
              <span className="w-3.5 h-3 rounded-xs bg-[#b91c1c]"></span> BSPP Kurang (Kg)
            </span>
          </div>
        </div>

        {(filterGranularity === 'bulan' ? monthlyBarData.length === 0 : chronologicalEntries.length === 0) ? (
          <div className="h-64 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
            Tidak ada data perbandingan untuk filter terpilih
          </div>
        ) : (
          <div className="relative overflow-x-auto">
            <div className="min-w-[700px] select-none">
              <svg
                ref={barSvgRef}
                viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                className="w-full h-auto overflow-visible font-sans"
              >
                {/* Horizontal Grid lines and Y-axis Labels for Kg */}
                {yTicksBar.map((val) => {
                  const y = PADDING.top + CHART_H - (val / (maxBarKg || 1)) * CHART_H;
                  return (
                    <g key={val}>
                      <line
                        x1={PADDING.left}
                        y1={y}
                        x2={SVG_WIDTH - PADDING.right}
                        y2={y}
                        stroke={val === 0 ? '#94a3b8' : '#e2e8f0'}
                        strokeWidth={val === 0 ? '1.2' : '1'}
                        strokeDasharray={val === 0 ? undefined : '3,3'}
                      />
                      <text
                        x={PADDING.left - 10}
                        y={y + 3.5}
                        textAnchor="end"
                        fill="#64748b"
                        fontSize="10"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {formatNumber(val)}
                      </text>
                    </g>
                  );
                })}

                {/* Y-axis Title */}
                <text
                  transform="rotate(-90)"
                  x={-(PADDING.top + CHART_H / 2)}
                  y={16}
                  textAnchor="middle"
                  fill="#475569"
                  fontSize="11"
                  fontWeight="600"
                  fontFamily="Inter, Arial, sans-serif"
                >
                  Kg
                </text>

                {/* Mode Per Bulan: Bars for Each Month */}
                {filterGranularity === 'bulan' ? (
                  monthlyBarData.map((m, idx) => {
                    const xCenter = getXForMonthIndex(idx, monthlyBarData.length);
                    const barWidth = Math.min(26, Math.max(12, (CHART_W / monthlyBarData.length) * 0.3));
                    const gap = 3;

                    const hLebih = (m.lebihKg / (maxBarKg || 1)) * CHART_H;
                    const hKurang = (m.kurangKg / (maxBarKg || 1)) * CHART_H;

                    const yLebih = PADDING.top + CHART_H - hLebih;
                    const yKurang = PADDING.top + CHART_H - hKurang;

                    const d = new Date(m.key + '-01');
                    const label = !isNaN(d.getTime())
                      ? d.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })
                      : m.label;

                    const showBarLabels = showPointValues && monthlyBarData.length <= 16;

                    return (
                      <g key={m.key} className="group">
                        {/* Bar Lebih (Hijau Pekat) */}
                        {m.lebihKg > 0 && (
                          <>
                            <rect
                              x={xCenter - barWidth - gap / 2}
                              y={yLebih}
                              width={barWidth}
                              height={Math.max(2, hLebih)}
                              rx="2"
                              fill="#047857"
                              className="transition-all hover:opacity-85 cursor-pointer"
                            >
                              <title>{`${label} - BSPP Lebih: ${formatNumber(m.lebihKg)} Kg`}</title>
                            </rect>
                            {showBarLabels && (
                              <text
                                x={xCenter - barWidth / 2 - gap / 2}
                                y={Math.max(14, yLebih - 5)}
                                textAnchor="middle"
                                fill="#047857"
                                fontSize="9"
                                fontWeight="700"
                                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                              >
                                {formatNumber(m.lebihKg)}
                              </text>
                            )}
                          </>
                        )}

                        {/* Bar Kurang (Merah Marun) */}
                        {m.kurangKg > 0 && (
                          <>
                            <rect
                              x={xCenter + gap / 2}
                              y={yKurang}
                              width={barWidth}
                              height={Math.max(2, hKurang)}
                              rx="2"
                              fill="#b91c1c"
                              className="transition-all hover:opacity-85 cursor-pointer"
                            >
                              <title>{`${label} - BSPP Kurang: ${formatNumber(m.kurangKg)} Kg`}</title>
                            </rect>
                            {showBarLabels && (
                              <text
                                x={xCenter + barWidth / 2 + gap / 2}
                                y={Math.max(14, yKurang - 5)}
                                textAnchor="middle"
                                fill="#b91c1c"
                                fontSize="9"
                                fontWeight="700"
                                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                              >
                                {formatNumber(m.kurangKg)}
                              </text>
                            )}
                          </>
                        )}

                        {/* X-axis Label */}
                        <text
                          x={xCenter}
                          y={PADDING.top + CHART_H + 20}
                          textAnchor="middle"
                          transform={`rotate(-35 ${xCenter} ${PADDING.top + CHART_H + 20})`}
                          fill="#64748b"
                          fontSize="10"
                          fontWeight="500"
                          fontFamily="Inter, Arial, sans-serif"
                        >
                          {label}
                        </text>
                      </g>
                    );
                  })
                ) : (
                  /* Mode Per Entri: Bars for Each Entry */
                  chronologicalEntries.map((e, idx) => {
                    const xCenter = getXForEntryIndex(idx, chronologicalEntries.length);
                    const barWidth = Math.min(18, Math.max(3, (CHART_W / Math.max(1, chronologicalEntries.length)) * 0.7));
                    const isLebih = e.status.includes('Lebih');
                    const isKurang = e.status.includes('Kurang');
                    const kgVal = Math.abs(e.selisihKg || 0);

                    const h = (kgVal / (maxBarKg || 1)) * CHART_H;
                    const y = PADDING.top + CHART_H - h;

                    return (
                      <g key={idx} className="group">
                        {kgVal > 0 && (
                          <rect
                            x={xCenter - barWidth / 2}
                            y={y}
                            width={barWidth}
                            height={Math.max(2, h)}
                            fill={isLebih ? '#047857' : isKurang ? '#b91c1c' : '#94a3b8'}
                            className="transition-all hover:opacity-85 cursor-pointer"
                          >
                            <title>{`[${formatTanggalIndo(e.tanggal)}] ${e.jenis} - ${e.status}: ${formatNumber(kgVal)} Kg (${formatPercent(e.selisihPersen)}%)`}</title>
                          </rect>
                        )}
                      </g>
                    );
                  })
                )}

                {/* X-axis labels for Mode Per Entri */}
                {filterGranularity === 'entri' && entryXAxisTicks.map((tick) => (
                  <text
                    key={tick.idx}
                    x={tick.x}
                    y={PADDING.top + CHART_H + 20}
                    textAnchor="middle"
                    transform={`rotate(-35 ${tick.x} ${PADDING.top + CHART_H + 20})`}
                    fill="#64748b"
                    fontSize="10"
                    fontWeight="500"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {tick.label}
                  </text>
                ))}
              </svg>
            </div>
          </div>
        )}
      </div>

      {/* Table Data Section — Terurut Tanggal Terbaru di Paling Atas */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-100/90 border-b border-slate-200 text-[10.5px] font-semibold text-slate-600 uppercase tracking-wider select-none">
              <th className="py-2.5 px-3 sm:px-4">Tanggal (Terbaru di Atas)</th>
              <th className="py-2.5 px-3 sm:px-4">Jenis</th>
              <th className="py-2.5 px-3 sm:px-4 text-right">Label Netto (Kg)</th>
              <th className="py-2.5 px-3 sm:px-4 text-right">Timbang Ulang (Kg)</th>
              <th className="py-2.5 px-3 sm:px-4 text-right">Selisih (Kg)</th>
              <th className="py-2.5 px-3 sm:px-4 text-right">Selisih (%)</th>
              <th className="py-2.5 px-3 sm:px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {tableEntries.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-slate-500">
                  <div className="max-w-md mx-auto space-y-1.5">
                    <p className="font-semibold text-slate-800 text-sm">
                      Tidak ada data BSPP yang cocok dengan filter atau periode terpilih.
                    </p>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Silakan sesuaikan pilihan jenis varian atau ubah periode waktu ke "Semua Periode" untuk melihat entri lainnya.
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              tableEntries.map((e, index) => {
                const isLebih = e.status.includes('Lebih');
                const isKurang = e.status.includes('Kurang');

                return (
                  <tr key={index} className="hover:bg-slate-50/90 transition-colors">
                    <td className="py-2 px-3 sm:px-4 whitespace-nowrap text-slate-700 font-medium">
                      {formatTanggalIndo(e.tanggal)}
                    </td>
                    <td className="py-2 px-3 sm:px-4 whitespace-nowrap font-bold text-slate-900">
                      {e.jenis}
                    </td>
                    <td className="py-2 px-3 sm:px-4 whitespace-nowrap text-right font-mono tabular-nums text-slate-700">
                      {formatNumber(e.labelNetto)}
                    </td>
                    <td className="py-2 px-3 sm:px-4 whitespace-nowrap text-right font-mono tabular-nums text-slate-700">
                      {formatNumber(e.timbangUlang)}
                    </td>
                    <td className={`py-2 px-3 sm:px-4 whitespace-nowrap text-right font-mono tabular-nums font-bold ${
                      isLebih ? 'text-emerald-700' : (isKurang ? 'text-rose-700' : 'text-slate-600')
                    }`}>
                      {formatNumber(e.selisihKg)}
                    </td>
                    <td className={`py-2 px-3 sm:px-4 whitespace-nowrap text-right font-mono tabular-nums font-semibold ${
                      isLebih ? 'text-emerald-700' : (isKurang ? 'text-rose-700' : 'text-slate-600')
                    }`}>
                      {formatPercent(e.selisihPersen)}%
                    </td>
                    <td className="py-2 px-3 sm:px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                          isLebih 
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' 
                            : isKurang 
                              ? 'bg-rose-50 text-rose-800 border border-rose-200' 
                              : 'bg-slate-50 text-slate-700 border border-slate-200'
                        }`}>
                          {e.status}
                        </span>
                        {isKurang && isRajangII && (
                          <span 
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200/80 cursor-help"
                            title="Deviasi susut selaras dengan suhu hangat gudang Lt 2 (31.7°C) & kelembapan Wagir"
                          >
                            <Flame className="w-2.5 h-2.5 text-amber-600" />
                            <span>Termal Lt 2</span>
                          </span>
                        )}
                        {e.suhuRuangan != null && (
                          <span 
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/80 cursor-help"
                            title={`Suhu harian tercatat pada kertas kerja: ${e.suhuRuangan}°C`}
                          >
                            <Thermometer className="w-2.5 h-2.5 text-emerald-600" />
                            <span>{e.suhuRuangan}°C</span>
                          </span>
                        )}
                        {isKurang && isBlend && (
                          <span 
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-cyan-50 text-cyan-800 border border-cyan-200/80 cursor-help"
                            title="Deviasi susut selaras dengan suhu ruang molen mixing (27.5°C - 28.0°C) pada DHP Blend"
                          >
                            <Activity className="w-2.5 h-2.5 text-cyan-600" />
                            <span>Suhu Molen</span>
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
        </>
      )}

      {/* Modal Opsi Cetak Langsung & Export PDF BSPP */}
      {isExportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          onClick={() => !isExporting && setIsExportModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/80 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                  <Printer className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Cetak &amp; Export Laporan BSPP</h3>
                  <p className="text-[11px] text-slate-500">Pilih bagian laporan, grafik, orientasi, dan ukuran kertas</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isExporting && setIsExportModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body Modal */}
            <div className="p-5 space-y-4 overflow-y-auto">
              {/* Info Filter Aktif */}
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-0.5">
                <div className="font-semibold text-slate-800 truncate">
                  {currentData.nama} — {filterJenis === 'all' ? 'Semua Jenis' : filterJenis}
                </div>
                <div className="text-[11px] text-slate-500">
                  {stats.count} entri &bull; Selisih{' '}
                  <span className="font-semibold text-slate-700 tabular-nums">
                    {formatNumber(stats.totalSelisihKg)} Kg ({formatPercent(stats.totalSelisihPersen)}%)
                  </span>
                </div>
              </div>

              {/* Pilih Bagian Laporan */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    Bagian Laporan yang Disertakan
                  </label>
                  <div className="flex items-center gap-1.5 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => {
                        setIncludeKpi(true);
                        setIncludeTrendChart(true);
                        setIncludeBarChart(true);
                        setIncludeTable(true);
                      }}
                      className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold cursor-pointer"
                    >
                      Semua
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIncludeKpi(true);
                        setIncludeTrendChart(true);
                        setIncludeBarChart(true);
                        setIncludeTable(false);
                      }}
                      className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 font-semibold cursor-pointer"
                    >
                      Grafik &amp; KPI
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIncludeKpi(false);
                        setIncludeTrendChart(false);
                        setIncludeBarChart(false);
                        setIncludeTable(true);
                      }}
                      className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 font-semibold cursor-pointer"
                    >
                      Tabel Saja
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setIncludeKpi(v => !v)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                      includeKpi ? 'border-blue-500 bg-blue-50/50' : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    {includeKpi ? <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" /> : <Square className="w-4 h-4 text-slate-400 shrink-0" />}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800">Ringkasan Statistik (4 Kartu KPI)</div>
                      <div className="text-[10.5px] text-slate-500">Jumlah data, selisih Kg, selisih %, dan frekuensi status</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={!canExportCharts}
                    onClick={() => setIncludeTrendChart(v => !v)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      canExportCharts && includeTrendChart ? 'border-blue-500 bg-blue-50/50' : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    {canExportCharts && includeTrendChart ? <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" /> : <Square className="w-4 h-4 text-slate-400 shrink-0" />}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800">Grafik 1: Tren Selisih (%)</div>
                      <div className="text-[10.5px] text-slate-500">
                        {canExportCharts
                          ? 'Grafik garis resolusi tinggi lengkap dengan nilai titik & legenda'
                          : 'Buka tab "1. Analisis Harian" untuk menyertakan grafik ini'}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={!canExportCharts}
                    onClick={() => setIncludeBarChart(v => !v)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      canExportCharts && includeBarChart ? 'border-blue-500 bg-blue-50/50' : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    {canExportCharts && includeBarChart ? <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" /> : <Square className="w-4 h-4 text-slate-400 shrink-0" />}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800">Grafik 2: Perbandingan Lebih vs Kurang (Kg)</div>
                      <div className="text-[10.5px] text-slate-500">
                        {canExportCharts
                          ? 'Grafik batang komparasi akumulasi berat lebih vs kurang'
                          : 'Buka tab "1. Analisis Harian" untuk menyertakan grafik ini'}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIncludeTable(v => !v)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                      includeTable ? 'border-blue-500 bg-blue-50/50' : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    {includeTable ? <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" /> : <Square className="w-4 h-4 text-slate-400 shrink-0" />}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800">Tabel Rincian Data BSPP ({tableEntries.length} baris)</div>
                      <div className="text-[10.5px] text-slate-500">Daftar lengkap tanggal, jenis, netto, timbang ulang, selisih &amp; status</div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Orientasi & Ukuran Kertas */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                    Orientasi Halaman
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPdfOrientation('portrait')}
                      className={`px-2.5 py-2 rounded-xl border text-center transition-all cursor-pointer ${
                        pdfOrientation === 'portrait'
                          ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/30 text-blue-800 font-bold'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 font-medium'
                      } text-xs`}
                    >
                      Portrait
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfOrientation('landscape')}
                      className={`px-2.5 py-2 rounded-xl border text-center transition-all cursor-pointer ${
                        pdfOrientation === 'landscape'
                          ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/30 text-blue-800 font-bold'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 font-medium'
                      } text-xs`}
                    >
                      Landscape
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                    Ukuran Kertas
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPdfPaperSize('a4')}
                      className={`px-2.5 py-2 rounded-xl border text-center transition-all cursor-pointer ${
                        pdfPaperSize === 'a4'
                          ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/30 text-blue-800 font-bold'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 font-medium'
                      } text-xs`}
                    >
                      A4
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfPaperSize('f4')}
                      className={`px-2.5 py-2 rounded-xl border text-center transition-all cursor-pointer ${
                        pdfPaperSize === 'f4'
                          ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/30 text-blue-800 font-bold'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 font-medium'
                      } text-xs`}
                    >
                      F4 / Folio
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 shrink-0">
              {!hasAnyExportSection ? (
                <span className="text-[11px] text-rose-600 font-medium">
                  Pilih minimal 1 bagian laporan untuk diekspor.
                </span>
              ) : (
                <span className="text-[11px] text-slate-500">
                  {pdfPaperSize.toUpperCase()} &bull; {pdfOrientation === 'portrait' ? 'Portrait' : 'Landscape'}
                </span>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={!hasAnyExportSection || isExporting}
                  onClick={() => handleRunExport('download')}
                  className="flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isExporting ? 'Memproses...' : 'Download PDF'}</span>
                </button>
                <button
                  type="button"
                  disabled={!hasAnyExportSection || isExporting}
                  onClick={() => handleRunExport('print')}
                  className="flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl text-white bg-blue-600 hover:bg-blue-700 shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isExporting ? 'Memproses...' : 'Cetak Langsung'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
