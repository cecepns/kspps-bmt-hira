import React, { useEffect, useState } from 'react';
import { request } from '../utils/request';
import { API_ENDPOINTS } from '../utils/endpoints';
import toast from 'react-hot-toast';
import { Printer, Calendar, FileSpreadsheet, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import { getTodayString, formatDateDisplay } from '../utils/date';
import { DENOMINATION_LIST } from '../utils/pecahan';

export const RekapLaporan = ({ user }) => {
  const isStaff = user?.role === 'pegawai';
  const [activeTab, setActiveTab] = useState('harian');
  const [tanggal, setTanggal] = useState(getTodayString());
  // Default range 7 hari terakhir untuk rekap mingguan
  const [tanggalDari, setTanggalDari] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return d.toISOString().split('T')[0];
  });
  const [tanggalSampai, setTanggalSampai] = useState(getTodayString());
  const [bulan, setBulan] = useState(new Date().getMonth() + 1);
  const [tahun, setTahun] = useState(new Date().getFullYear());
  const [selectedUserId, setSelectedUserId] = useState(isStaff && user?.id ? String(user.id) : '');
  const [userOptions, setUserOptions] = useState([]);
  const [loading, setLoading] = useState(true);

  // Rekap Data State
  const [rekapHarianData, setRekapHarianData] = useState(null);
  const [rekapMingguanData, setRekapMingguanData] = useState(null);
  const [rekapBulananData, setRekapBulananData] = useState(null);

  useEffect(() => {
    if (!isStaff) {
      fetchUsers();
    }
  }, [isStaff]);

  useEffect(() => {
    if (activeTab === 'harian') {
      fetchRekapHarian();
    } else if (activeTab === 'mingguan') {
      fetchRekapMingguan();
    } else {
      fetchRekapBulanan();
    }
  }, [activeTab, tanggal, tanggalDari, tanggalSampai, bulan, tahun, selectedUserId]);

  const fetchUsers = async () => {
    try {
      const res = await request.get(API_ENDPOINTS.USERS.LIST, { limit: 100 });
      if (res.success) {
        setUserOptions(res.data || []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchRekapHarian = async () => {
    setLoading(true);
    try {
      const params = { tanggal };
      if (selectedUserId) params.user_id = selectedUserId;
      const res = await request.get(API_ENDPOINTS.REKAP.HARIAN, params);
      if (res.success) {
        setRekapHarianData(res.data);
      }
    } catch (err) {
      toast.error('Gagal mengambil rekap harian');
    } finally {
      setLoading(false);
    }
  };

  const fetchRekapMingguan = async () => {
    setLoading(true);
    try {
      const params = { tanggal_dari: tanggalDari, tanggal_sampai: tanggalSampai };
      if (selectedUserId) params.user_id = selectedUserId;
      const res = await request.get(API_ENDPOINTS.REKAP.MINGGUAN, params);
      if (res.success) {
        setRekapMingguanData(res.data);
      }
    } catch (err) {
      toast.error('Gagal mengambil rekap mingguan');
    } finally {
      setLoading(false);
    }
  };

  const fetchRekapBulanan = async () => {
    setLoading(true);
    try {
      const params = { bulan, tahun };
      if (selectedUserId) params.user_id = selectedUserId;
      const res = await request.get(API_ENDPOINTS.REKAP.BULANAN, params);
      if (res.success) {
        setRekapBulananData(res.data);
      }
    } catch (err) {
      toast.error('Gagal mengambil rekap bulanan');
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  // Rumus Hasil Pengendapan: Hasil Collector - Sirela Penarikan
  const collectorNominal = Number(rekapHarianData?.collector_summary?.total_nominal || 0);
  const collectorTransaksi = Number(rekapHarianData?.collector_summary?.total_transaksi || 0);

  const sirelaPenarikanNominal = (rekapHarianData?.slip || [])
    .filter(item => item.tipe === 'penarikan')
    .reduce((sum, item) => sum + Number(item.nominal || 0), 0) || Number(rekapHarianData?.laporan_kas?.pengeluaran_sibela || 0);

  const pengendapan = collectorNominal - sirelaPenarikanNominal;

  const totalTransaksiNominal = (rekapHarianData?.slip || []).reduce((sum, item) => sum + Number(item.nominal || 0), 0);

  const totalJumlahKunjungan = (rekapHarianData?.slip?.length || 0) +
    (rekapHarianData?.prospek?.length || 0) +
    (rekapHarianData?.tidak_transaksi?.length || 0) +
    (rekapHarianData?.tidak_dikunjungi?.length || 0) +
    (rekapHarianData?.survey_pembiayaan?.length || 0);

  const selectedUserObj = userOptions.find(u => String(u.id) === String(selectedUserId));

  const exportToExcel = () => {
    const workbook = XLSX.utils.book_new();

    if (activeTab === 'harian') {
      // Summary Sheet
      const summaryData = [
        { METRIK: 'JUMLAH TRANSAKSI SLIP', NILAI: rekapHarianData?.slip?.length || 0 },
        { METRIK: 'TOTAL NOMINAL TRANSAKSI SLIP', NILAI: totalTransaksiNominal },
        { METRIK: 'JUMLAH TRANSAKSI COLLECTOR', NILAI: collectorTransaksi },
        { METRIK: 'TOTAL NOMINAL COLLECTOR', NILAI: collectorNominal },
        { METRIK: 'SIRELA PENARIKAN TUNAI', NILAI: sirelaPenarikanNominal },
        { METRIK: 'HASIL PENGENDAPAN (COLLECTOR - SIRELA PENARIKAN)', NILAI: pengendapan },
        { METRIK: 'JUMLAH TARGET CANVASING', NILAI: rekapHarianData?.survey_pembiayaan?.length || 0 },
        { METRIK: 'JUMLAH KUNJUNGAN (TOTAL)', NILAI: totalJumlahKunjungan }
      ];
      const wsSum = XLSX.utils.json_to_sheet(summaryData);
      XLSX.utils.book_append_sheet(workbook, wsSum, 'Ringkasan Kunjungan');

      // 0. Input Collector Sheet
      const collectorData = (rekapHarianData?.collector || []).map((item, idx) => ({
        NO: idx + 1,
        MARKETING: item.pegawai_nama || '-',
        TANGGAL: formatDateDisplay(item.tanggal),
        JUMLAH_TRANSAKSI: item.jumlah_transaksi,
        JUMLAH_NOMINAL: item.jumlah_nominal,
        KETERANGAN: item.keterangan || '-'
      }));
      const wsCollector = XLSX.utils.json_to_sheet(collectorData);
      XLSX.utils.book_append_sheet(workbook, wsCollector, 'Input Collector');

      // 1. Slip Setoran/Penarikan Sheet
      const slipData = (rekapHarianData?.slip || []).map((item, idx) => ({
        NO: idx + 1,
        REK: item.no_rek,
        NAMA: item.nama,
        ALAMAT: item.alamat,
        TIPE: item.tipe,
        NOMINAL: item.nominal,
        KETERANGAN: item.keterangan || '-'
      }));
      const wsSlip = XLSX.utils.json_to_sheet(slipData);
      XLSX.utils.book_append_sheet(workbook, wsSlip, 'Slip Transaksi');

      // 2. Prospek Sheet
      const prospekData = (rekapHarianData?.prospek || []).map((item, idx) => ({
        NO: idx + 1,
        NAMA: item.nama,
        ALAMAT_TEMPAT: item.alamat_tempat,
        TITIK_KOORDINAT: item.titik_koordinat || '-',
        NO_HP_WA: item.no_hp || '-',
        HASIL: item.hasil,
        KETERANGAN: item.keterangan || '-'
      }));
      const wsProspek = XLSX.utils.json_to_sheet(prospekData);
      XLSX.utils.book_append_sheet(workbook, wsProspek, 'Daftar Prospek');

      // 3. Target Canvasing Sheet (Sebelumnya Survey Pembiayaan)
      const surveyData = (rekapHarianData?.survey_pembiayaan || []).map((item, idx) => ({
        NO: idx + 1,
        NAMA: item.nama,
        ALAMAT: item.alamat,
        TITIK_KOORDINAT: item.titik_koordinat || '-',
        NO_HP_WA: item.no_hp || '-',
        OPSI_LAYANAN: item.jenis_layanan || 'Target Canvasing',
        PLAFOND: item.jumlah_plafond || 0,
        HASIL_CANVASING: item.hasil_survey || '-',
        KETERANGAN: item.keterangan || '-'
      }));
      const wsSurvey = XLSX.utils.json_to_sheet(surveyData);
      XLSX.utils.book_append_sheet(workbook, wsSurvey, 'Target Canvasing');

      // 4. Tidak Transaksi & Tidak Dikunjungi
      const tdkTxData = (rekapHarianData?.tidak_transaksi || []).map((item, idx) => ({
        NO: idx + 1,
        REK: item.no_rek,
        NAMA: item.nama,
        KETERANGAN: item.keterangan || '-'
      }));
      const wsTdkTx = XLSX.utils.json_to_sheet(tdkTxData);
      XLSX.utils.book_append_sheet(workbook, wsTdkTx, 'Tidak Transaksi');

      const tdkKunjungData = (rekapHarianData?.tidak_dikunjungi || []).map((item, idx) => ({
        NO: idx + 1,
        REK: item.no_rek,
        NAMA: item.nama,
        KETERANGAN: item.keterangan || '-'
      }));
      const wsTdkKunjung = XLSX.utils.json_to_sheet(tdkKunjungData);
      XLSX.utils.book_append_sheet(workbook, wsTdkKunjung, 'Tidak Dikunjungi');

      // 5. Laporan Kas & Pecahan Summary
      const kasInfo = [
        { KETERANGAN: 'KAS KANTOR', KAS_MASUK: rekapHarianData?.laporan_kas?.kas_kantor || 0, KAS_KELUAR: 0 },
        { KETERANGAN: 'KOLEKTOR', KAS_MASUK: rekapHarianData?.laporan_kas?.kolektor || 0, KAS_KELUAR: 0 },
        { KETERANGAN: 'SIRELA', KAS_MASUK: rekapHarianData?.laporan_kas?.penerimaan_sibela || 0, KAS_KELUAR: rekapHarianData?.laporan_kas?.pengeluaran_sibela || 0 },
        { KETERANGAN: 'PINJAMAN', KAS_MASUK: 0, KAS_KELUAR: rekapHarianData?.laporan_kas?.pengeluaran_pinjaman || 0 },
        { KETERANGAN: 'BIAYA OPERASIONAL', KAS_MASUK: 0, KAS_KELUAR: rekapHarianData?.laporan_kas?.pengeluaran_operasional || 0 },
        { KETERANGAN: 'LAIN-LAIN', KAS_MASUK: rekapHarianData?.laporan_kas?.penerimaan_lain || 0, KAS_KELUAR: rekapHarianData?.laporan_kas?.pengeluaran_lain || 0 },
        { KETERANGAN: 'TOTAL', KAS_MASUK: rekapHarianData?.laporan_kas?.total_kas_masuk || 0, KAS_KELUAR: rekapHarianData?.laporan_kas?.total_kas_keluar || 0 },
        { KETERANGAN: 'KAS DISETOR (PECAHAN TUNAI)', KAS_MASUK: rekapHarianData?.rincian_pecahan?.jumlah_total || 0, KAS_KELUAR: 0 }
      ];
      const wsKas = XLSX.utils.json_to_sheet(kasInfo);
      XLSX.utils.book_append_sheet(workbook, wsKas, 'Laporan Kas');

      // 6. Rincian Pecahan Uang Tunai Sheet
      const pecahanData = rekapHarianData?.rincian_pecahan || {};
      const pecahanRows = DENOMINATION_LIST.map((d) => {
        const qty = Number(pecahanData[d.key] || 0);
        return {
          RINCIAN: d.type,
          PECAHAN: d.label,
          JUMLAH_LEMBAR_KOIN: qty,
          TOTAL_RP: qty * d.value
        };
      });
      pecahanRows.push({
        RINCIAN: 'TOTAL',
        PECAHAN: 'JUMLAH TOTAL KAS DISETOR',
        JUMLAH_LEMBAR_KOIN: '',
        TOTAL_RP: Number(pecahanData.jumlah_total || 0)
      });
      const wsPecahan = XLSX.utils.json_to_sheet(pecahanRows);
      XLSX.utils.book_append_sheet(workbook, wsPecahan, 'Rincian Pecahan Kas');

      XLSX.writeFile(workbook, `Rekap_Harian_BMT_Hira_${tanggal}.xlsx`);
    } else if (activeTab === 'mingguan') {
      const mingguanCollectorNominal = Number(rekapMingguanData?.collector_total_nominal || 0);
      const mingguanCollectorTx = Number(rekapMingguanData?.collector_total_transaksi || 0);
      const mingguanPenarikan = Number(rekapMingguanData?.total_penarikan || 0);
      const mingguanPengendapan = mingguanCollectorNominal - mingguanPenarikan;

      const mingguanRows = [
        { KETERANGAN: 'Total Setoran Tunai', NOMINAL: rekapMingguanData?.total_setoran || 0 },
        { KETERANGAN: 'Total Penarikan Tunai (Sirela Penarikan)', NOMINAL: mingguanPenarikan },
        { KETERANGAN: 'Total Transaksi Slip', JUMLAH: rekapMingguanData?.total_transaksi_count || 0 },
        { KETERANGAN: 'Total Nominal Collector', NOMINAL: mingguanCollectorNominal },
        { KETERANGAN: 'Total Transaksi Collector', JUMLAH: mingguanCollectorTx },
        { KETERANGAN: 'Hasil Pengendapan (Collector - Sirela Penarikan)', NOMINAL: mingguanPengendapan },
        { KETERANGAN: 'Jumlah Kunjungan (Total)', JUMLAH: rekapMingguanData?.total_kunjungan_count || 0 },
        { KETERANGAN: 'Total Calon Prospek', JUMLAH: rekapMingguanData?.total_prospek_count || 0 },
        { KETERANGAN: 'Total Target Canvasing', JUMLAH: rekapMingguanData?.total_survey_count || 0 }
      ];
      const wsMingguan = XLSX.utils.json_to_sheet(mingguanRows);
      XLSX.utils.book_append_sheet(workbook, wsMingguan, 'Rekap Mingguan');

      XLSX.writeFile(workbook, `Rekap_Mingguan_BMT_Hira_${tanggalDari}_sd_${tanggalSampai}.xlsx`);
    } else {
      const bulananCollectorNominal = Number(rekapBulananData?.collector_total_nominal || 0);
      const bulananCollectorTx = Number(rekapBulananData?.collector_total_transaksi || 0);
      const bulananPenarikan = Number(rekapBulananData?.total_penarikan || 0);
      // Rumus Pengendapan: hasil collector - sirela penarikan
      const bulananPengendapan = bulananCollectorNominal - bulananPenarikan;

      const bulananRows = [
        { KETERANGAN: 'Total Setoran Tunai', NOMINAL: rekapBulananData?.total_setoran || 0 },
        { KETERANGAN: 'Total Penarikan Tunai (Sirela Penarikan)', NOMINAL: bulananPenarikan },
        { KETERANGAN: 'Total Transaksi Slip', JUMLAH: rekapBulananData?.total_transaksi_count || 0 },
        { KETERANGAN: 'Total Nominal Collector', NOMINAL: bulananCollectorNominal },
        { KETERANGAN: 'Total Transaksi Collector', JUMLAH: bulananCollectorTx },
        { KETERANGAN: 'Hasil Pengendapan (Collector - Sirela Penarikan)', NOMINAL: bulananPengendapan },
        { KETERANGAN: 'Jumlah Kunjungan (Total)', JUMLAH: rekapBulananData?.total_kunjungan_count || 0 },
        { KETERANGAN: 'Total Calon Prospek', JUMLAH: rekapBulananData?.total_prospek_count || 0 },
        { KETERANGAN: 'Total Target Canvasing', JUMLAH: rekapBulananData?.total_survey_count || 0 },
        { KETERANGAN: 'Total Anggota Registered', JUMLAH: rekapBulananData?.total_anggota_count || 0 }
      ];
      const wsBulanan = XLSX.utils.json_to_sheet(bulananRows);
      XLSX.utils.book_append_sheet(workbook, wsBulanan, 'Rekap Bulanan');

      XLSX.writeFile(workbook, `Rekap_Bulanan_BMT_Hira_${bulan}_${tahun}.xlsx`);
    }
    toast.success('File Excel berhasil diunduh');
  };

  const formatRupiah = (num) => {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(num || 0);
  };

  return (
    <div className="space-y-6">
      {/* Top Filter & Actions (Hidden when printing) */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          <button
            onClick={() => setActiveTab('harian')}
            className={`px-3 py-2 text-xs font-bold rounded-lg transition whitespace-nowrap ${
              activeTab === 'harian' ? 'bg-white text-sky-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            REKAP HARIAN LENGKAP
          </button>
          <button
            onClick={() => setActiveTab('mingguan')}
            className={`px-3 py-2 text-xs font-bold rounded-lg transition whitespace-nowrap ${
              activeTab === 'mingguan' ? 'bg-white text-sky-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            REKAP MINGGUAN
          </button>
          <button
            onClick={() => setActiveTab('bulanan')}
            className={`px-3 py-2 text-xs font-bold rounded-lg transition whitespace-nowrap ${
              activeTab === 'bulanan' ? 'bg-white text-sky-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            REKAP BULANAN
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {/* Employee Filter */}
          {!isStaff ? (
            <div className="flex items-center gap-1.5">
              <label className="text-xs font-semibold text-slate-600">Marketing:</label>
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none bg-slate-50 font-medium"
              >
                <option value="">-- Semua Marketing --</option>
                {userOptions.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nama} ({u.jabatan || 'Marketing'})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="px-3 py-1.5 bg-sky-50 border border-sky-200 rounded-xl text-xs font-semibold text-sky-800">
              Marketing: {user?.nama}
            </div>
          )}

          {activeTab === 'harian' ? (
            <input
              type="date"
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none bg-slate-50 font-medium"
            />
          ) : activeTab === 'mingguan' ? (
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-xl px-2 py-1">
              <span className="text-[11px] font-semibold text-slate-500">Dari:</span>
              <input
                type="date"
                value={tanggalDari}
                onChange={(e) => setTanggalDari(e.target.value)}
                className="text-xs bg-transparent outline-none font-medium text-slate-700"
              />
              <span className="text-[11px] font-semibold text-slate-500">s/d</span>
              <input
                type="date"
                value={tanggalSampai}
                onChange={(e) => setTanggalSampai(e.target.value)}
                className="text-xs bg-transparent outline-none font-medium text-slate-700"
              />
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <select
                value={bulan}
                onChange={(e) => setBulan(Number(e.target.value))}
                className="px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none bg-slate-50 font-medium"
              >
                {[
                  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
                  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
                ].map((m, i) => (
                  <option key={i + 1} value={i + 1}>{m}</option>
                ))}
              </select>
              <select
                value={tahun}
                onChange={(e) => setTahun(Number(e.target.value))}
                className="px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none bg-slate-50 font-medium"
              >
                {[2030, 2029, 2028, 2027, 2026, 2025, 2024].map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
          )}

          <button
            onClick={exportToExcel}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-md transition flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>DOWNLOAD EXCEL</span>
          </button>

          <button
            onClick={handlePrint}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl shadow-md transition flex items-center gap-2"
          >
            <Printer className="w-4 h-4" />
            <span>CETAK / CETAK PDF</span>
          </button>
        </div>
      </div>

      {/* Printable Area Format Sesuai Excel Client */}
      <div id="printable-area" className="bg-white p-6 sm:p-10 rounded-2xl border border-slate-200 shadow-sm space-y-8 text-slate-900">
        {/* Letterhead Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b-2 border-slate-900 pb-4 gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 sm:w-16 sm:h-16 flex items-center justify-center flex-shrink-0">
              <img src="/logo.jpeg" alt="Logo BMT Hira" className="w-full h-full object-contain" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-black tracking-tight text-slate-900">KSPPS BMT HIRA</h1>
              <p className="text-[10px] sm:text-xs font-bold text-sky-700 uppercase tracking-widest">LAPORAN HARIAN MARKETING</p>
              <p className="text-[10px] sm:text-[11px] text-slate-500">Kantor Layanan Simpan Pinjam Syariah</p>
            </div>
          </div>
          <div className="text-left sm:text-right">
            <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-slate-800">
              {activeTab === 'harian'
                ? 'LAPORAN REKAPITULASI HARIAN'
                : activeTab === 'mingguan'
                ? 'LAPORAN REKAPITULASI MINGGUAN'
                : 'LAPORAN REKAPITULASI BULANAN'}
            </h2>
            <p className="text-xs font-semibold text-slate-700 mt-0.5">
              MARKETING: <span className="font-bold text-sky-800">{isStaff ? user?.nama : (selectedUserObj ? selectedUserObj.nama : 'SEMUA MARKETING')}</span>
            </p>
            <p className="text-xs font-medium text-slate-600">
              {activeTab === 'harian'
                ? `HARI / TGL : ${tanggal}`
                : activeTab === 'mingguan'
                ? `PERIODE : ${formatDateDisplay(tanggalDari)} s/d ${formatDateDisplay(tanggalSampai)}`
                : `Periode: ${bulan} / ${tahun}`}
            </p>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">Menyiapkan format rekapitulasi...</div>
        ) : activeTab === 'harian' ? (
          <div className="space-y-6 text-xs overflow-hidden">
            {/* SUMMARY BARIS ATAS SESUAI EXCEL CLIENT */}
            <div className="border border-slate-900 rounded-lg overflow-hidden">
              <div className="bg-slate-900 text-white p-2 font-bold uppercase text-[11px] tracking-wider flex items-center justify-between">
                <span>TRANSAKSI KOLEKTOR / MARKETING</span>
                {rekapHarianData?.collector?.length > 0 && (
                  <span className="text-[10px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded font-bold border border-amber-500/30">
                    {rekapHarianData.collector.length} Input Collector
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-300 text-center bg-slate-50">
                <div className="p-2">
                  <span className="block text-[10px] font-bold text-slate-600 uppercase">JUMLAH TRANSAKSI</span>
                  <span className="text-xs sm:text-sm font-black text-slate-900">
                    {collectorTransaksi > 0 ? `${collectorTransaksi} Transaksi` : `${rekapHarianData?.slip?.length || 0} Slip`}
                  </span>
                </div>
                <div className="p-2">
                  <span className="block text-[10px] font-bold text-slate-600 uppercase">TOTAL NOMINAL</span>
                  <span className="text-xs sm:text-sm font-black text-emerald-700">
                    {formatRupiah(collectorNominal > 0 ? collectorNominal : totalTransaksiNominal)}
                  </span>
                </div>
                <div className="p-2 bg-sky-50/50">
                  <span className="block text-[10px] font-bold text-sky-900 uppercase">HASIL PENGENDAPAN</span>
                  <span className={`text-xs sm:text-sm font-black ${pengendapan !== 0 ? 'text-sky-800' : 'text-slate-700'}`}>
                    {formatRupiah(pengendapan)}
                  </span>
                  <span className="block text-[9px] text-slate-500 font-medium mt-0.5">
                    Collector - Sirela Penarikan ({formatRupiah(sirelaPenarikanNominal)})
                  </span>
                </div>
                <div className="p-2 bg-amber-100/80">
                  <span className="block text-[10px] font-black text-amber-900 uppercase">JUMLAH KUNJUNGAN</span>
                  <span className="text-sm sm:text-base font-black text-amber-700">{totalJumlahKunjungan}</span>
                </div>
              </div>
            </div>

            {/* 0. DAFTAR INPUT TRANSAKSI COLLECTOR */}
            <div>
              <div className="flex items-center justify-between mb-2 bg-amber-50/70 p-2 rounded border border-amber-200">
                <h3 className="font-bold text-amber-900 uppercase tracking-wider text-xs">
                  DAFTAR INPUT TRANSAKSI COLLECTOR
                </h3>
                <span className="text-[11px] font-bold text-amber-800">
                  {rekapHarianData?.collector?.length || 0} Data ({collectorTransaksi} Transaksi - {formatRupiah(collectorNominal)})
                </span>
              </div>
              <div className="overflow-x-auto border border-slate-300 rounded">
                <table className="w-full border-collapse text-left min-w-[500px]">
                  <thead className="bg-slate-50 text-slate-700 font-bold uppercase">
                    <tr>
                      <th className="border-b border-r border-slate-300 p-2 w-10 text-center">NO</th>
                      <th className="border-b border-r border-slate-300 p-2">PETUGAS MARKETING / COLLECTOR</th>
                      <th className="border-b border-r border-slate-300 p-2 text-center">JUMLAH TRANSAKSI</th>
                      <th className="border-b border-r border-slate-300 p-2 text-right">JUMLAH NOMINAL (Rp)</th>
                      <th className="border-b border-slate-300 p-2">KETERANGAN</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(!rekapHarianData?.collector || rekapHarianData?.collector?.length === 0) ? (
                      <tr><td colSpan={5} className="p-3 text-center text-slate-400">Nihil / Belum ada inputan collector</td></tr>
                    ) : (
                      rekapHarianData?.collector?.map((item, idx) => (
                        <tr key={item.id} className="border-b border-slate-200 last:border-b-0 hover:bg-amber-50/30">
                          <td className="border-r border-slate-200 p-2 text-center">{idx + 1}</td>
                          <td className="border-r border-slate-200 p-2 font-semibold text-slate-800">{item.pegawai_nama || '-'}</td>
                          <td className="border-r border-slate-200 p-2 text-center font-bold text-amber-700">{item.jumlah_transaksi} Transaksi</td>
                          <td className="border-r border-slate-200 p-2 text-right font-bold text-emerald-700">{formatRupiah(item.jumlah_nominal)}</td>
                          <td className="p-2 text-slate-600">{item.keterangan || '-'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 1. SLIP SETORAN & PENARIKAN */}
            <div>
              <h3 className="font-bold text-slate-800 uppercase tracking-wider mb-2 bg-slate-100 p-2 rounded border border-slate-200">
                DAFTAR ANGGOTA PENARIKAN DAN SETORAN TUNAI (SLIP)
              </h3>
              <div className="overflow-x-auto border border-slate-300 rounded">
                <table className="w-full border-collapse text-left min-w-[500px]">
                  <thead className="bg-slate-50 text-slate-700 font-bold uppercase">
                    <tr>
                      <th className="border-b border-r border-slate-300 p-2 w-10 text-center">NO</th>
                      <th className="border-b border-r border-slate-300 p-2">REK</th>
                      <th className="border-b border-r border-slate-300 p-2">NAMA</th>
                      <th className="border-b border-r border-slate-300 p-2">ALAMAT</th>
                      <th className="border-b border-r border-slate-300 p-2 text-center">TIPE</th>
                      <th className="border-b border-slate-300 p-2 text-right">NOMINAL (Rp)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rekapHarianData?.slip?.length === 0 ? (
                      <tr><td colSpan={6} className="p-3 text-center text-slate-400">Nihil</td></tr>
                    ) : (
                      rekapHarianData?.slip?.map((item, idx) => (
                        <tr key={item.id} className="border-b border-slate-200 last:border-b-0">
                          <td className="border-r border-slate-200 p-2 text-center">{idx + 1}</td>
                          <td className="border-r border-slate-200 p-2 font-mono font-bold">{item.no_rek}</td>
                          <td className="border-r border-slate-200 p-2 font-semibold">{item.nama}</td>
                          <td className="border-r border-slate-200 p-2">{item.alamat}</td>
                          <td className="border-r border-slate-200 p-2 text-center font-bold uppercase">{item.tipe}</td>
                          <td className="p-2 text-right font-bold">{formatRupiah(item.nominal)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2. DAFTAR PROSPEK */}
            <div>
              <h3 className="font-bold text-slate-800 uppercase tracking-wider mb-2 bg-slate-100 p-2 rounded border border-slate-200">
                DAFTAR PROSPEK
              </h3>
              <div className="overflow-x-auto border border-slate-300 rounded">
                <table className="w-full border-collapse text-left min-w-[500px]">
                  <thead className="bg-slate-50 text-slate-700 font-bold uppercase">
                    <tr>
                      <th className="border-b border-r border-slate-300 p-2 w-10 text-center">NO</th>
                      <th className="border-b border-r border-slate-300 p-2">NAMA</th>
                      <th className="border-b border-r border-slate-300 p-2">ALAMAT/TEMPAT</th>
                      <th className="border-b border-r border-slate-300 p-2">LOKASI GPS</th>
                      <th className="border-b border-r border-slate-300 p-2">NO. HP / WA</th>
                      <th className="border-b border-r border-slate-300 p-2">HASIL</th>
                      <th className="border-b border-slate-300 p-2">KETERANGAN</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rekapHarianData?.prospek?.length === 0 ? (
                      <tr><td colSpan={7} className="p-3 text-center text-slate-400">Nihil</td></tr>
                    ) : (
                      rekapHarianData?.prospek?.map((item, idx) => (
                        <tr key={item.id} className="border-b border-slate-200 last:border-b-0">
                          <td className="border-r border-slate-200 p-2 text-center">{idx + 1}</td>
                          <td className="border-r border-slate-200 p-2 font-semibold">{item.nama}</td>
                          <td className="border-r border-slate-200 p-2">{item.alamat_tempat}</td>
                          <td className="border-r border-slate-200 p-2 font-mono text-[11px]">
                            {item.titik_koordinat ? (
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.titik_koordinat)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-sky-600 hover:underline"
                              >
                                {item.titik_koordinat}
                              </a>
                            ) : '-'}
                          </td>
                          <td className="border-r border-slate-200 p-2 font-mono text-[11px]">{item.no_hp || '-'}</td>
                          <td className="border-r border-slate-200 p-2 font-bold">{item.hasil}</td>
                          <td className="p-2">{item.keterangan}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 3. TARGET CANVASING (SEBELUMNYA SURVEY PEMBIAYAAN) */}
            <div>
              <h3 className="font-bold text-slate-800 uppercase tracking-wider mb-2 bg-slate-100 p-2 rounded border border-slate-200">
                TARGET CANVASING
              </h3>
              <div className="overflow-x-auto border border-slate-300 rounded">
                <table className="w-full border-collapse text-left min-w-[500px]">
                  <thead className="bg-slate-50 text-slate-700 font-bold uppercase">
                    <tr>
                      <th className="border-b border-r border-slate-300 p-2 w-10 text-center">NO</th>
                      <th className="border-b border-r border-slate-300 p-2">NAMA</th>
                      <th className="border-b border-r border-slate-300 p-2">ALAMAT</th>
                      <th className="border-b border-r border-slate-300 p-2">LOKASI GPS</th>
                      <th className="border-b border-r border-slate-300 p-2">NO. HP / WA</th>
                      <th className="border-b border-r border-slate-300 p-2 text-center">OPSI / LAYANAN CANVASING</th>
                      <th className="border-b border-r border-slate-300 p-2 text-right">PLAFOND (Rp)</th>
                      <th className="border-b border-r border-slate-300 p-2">HASIL TARGET CANVASING</th>
                      <th className="border-b border-slate-300 p-2">KETERANGAN</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rekapHarianData?.survey_pembiayaan?.length === 0 ? (
                      <tr><td colSpan={9} className="p-3 text-center text-slate-400">Nihil</td></tr>
                    ) : (
                      rekapHarianData?.survey_pembiayaan?.map((item, idx) => (
                        <tr key={item.id} className="border-b border-slate-200 last:border-b-0">
                          <td className="border-r border-slate-200 p-2 text-center">{idx + 1}</td>
                          <td className="border-r border-slate-200 p-2 font-semibold">{item.nama}</td>
                          <td className="border-r border-slate-200 p-2">{item.alamat}</td>
                          <td className="border-r border-slate-200 p-2 font-mono text-[11px]">
                            {item.titik_koordinat ? (
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.titik_koordinat)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-sky-600 hover:underline"
                              >
                                {item.titik_koordinat}
                              </a>
                            ) : '-'}
                          </td>
                          <td className="border-r border-slate-200 p-2 font-mono text-[11px]">{item.no_hp || '-'}</td>
                          <td className="border-r border-slate-200 p-2 text-center font-bold uppercase text-[10px]">
                            {item.jenis_layanan}
                          </td>
                          <td className="border-r border-slate-200 p-2 text-right font-bold">
                            {formatRupiah(item.jumlah_plafond)}
                          </td>
                          <td className="border-r border-slate-200 p-2">{item.hasil_survey || '-'}</td>
                          <td className="p-2">{item.keterangan || '-'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 4 & 5. ANGGOTA TIDAK TRANSAKSI & TIDAK DIKUNJUNGI */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <h4 className="font-bold text-slate-800 uppercase mb-2">DAFTAR ANGGOTA YANG TIDAK TRANSAKSI</h4>
                <div className="overflow-x-auto border border-slate-300 rounded">
                  <table className="w-full border-collapse text-left text-[11px] min-w-[320px]">
                    <thead className="bg-slate-50 font-bold uppercase">
                      <tr>
                        <th className="border-b border-r border-slate-300 p-1.5 w-8 text-center">NO</th>
                        <th className="border-b border-r border-slate-300 p-1.5">REK</th>
                        <th className="border-b border-r border-slate-300 p-1.5">NAMA</th>
                        <th className="border-b border-slate-300 p-1.5">KETERANGAN</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rekapHarianData?.tidak_transaksi?.length === 0 ? (
                        <tr><td colSpan={4} className="p-2 text-center text-slate-400">Nihil</td></tr>
                      ) : (
                        rekapHarianData?.tidak_transaksi?.map((item, idx) => (
                          <tr key={item.id} className="border-b border-slate-200 last:border-b-0">
                            <td className="border-r border-slate-200 p-1.5 text-center">{idx + 1}</td>
                            <td className="border-r border-slate-200 p-1.5 font-mono">{item.no_rek}</td>
                            <td className="border-r border-slate-200 p-1.5 font-medium">{item.nama}</td>
                            <td className="p-1.5">{item.keterangan}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 uppercase mb-2">DAFTAR ANGGOTA YANG TIDAK DIKUNJUNGI</h4>
                <div className="overflow-x-auto border border-slate-300 rounded">
                  <table className="w-full border-collapse text-left text-[11px] min-w-[320px]">
                    <thead className="bg-slate-50 font-bold uppercase">
                      <tr>
                        <th className="border-b border-r border-slate-300 p-1.5 w-8 text-center">NO</th>
                        <th className="border-b border-r border-slate-300 p-1.5">REK</th>
                        <th className="border-b border-r border-slate-300 p-1.5">NAMA</th>
                        <th className="border-b border-slate-300 p-1.5">KETERANGAN</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rekapHarianData?.tidak_dikunjungi?.length === 0 ? (
                        <tr><td colSpan={4} className="p-2 text-center text-slate-400">Nihil</td></tr>
                      ) : (
                        rekapHarianData?.tidak_dikunjungi?.map((item, idx) => (
                          <tr key={item.id} className="border-b border-slate-200 last:border-b-0">
                            <td className="border-r border-slate-200 p-1.5 text-center">{idx + 1}</td>
                            <td className="border-r border-slate-200 p-1.5 font-mono">{item.no_rek}</td>
                            <td className="border-r border-slate-200 p-1.5 font-medium">{item.nama}</td>
                            <td className="p-1.5">{item.keterangan}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* 6. LAPORAN HARIAN KAS MATRIKS */}
            <div>
              <h3 className="font-bold text-slate-800 uppercase tracking-wider mb-2 bg-slate-100 p-2 rounded border border-slate-200">
                LAPORAN HARIAN KAS
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 border border-slate-300 rounded overflow-hidden">
                {/* Penerimaan */}
                <div className="border-b sm:border-b-0 sm:border-r border-slate-300">
                  <div className="bg-slate-100 font-bold p-2 text-center border-b border-slate-300">PENERIMAAN</div>
                  <div className="p-2 space-y-1">
                    <div className="flex justify-between"><span>1. KAS KANTOR</span><span className="font-bold">{formatRupiah(rekapHarianData?.laporan_kas?.kas_kantor)}</span></div>
                    <div className="flex justify-between"><span>2. KOLEKTOR</span><span className="font-bold">{formatRupiah(rekapHarianData?.laporan_kas?.kolektor)}</span></div>
                    <div className="flex justify-between"><span>3. SIRELA</span><span className="font-bold">{formatRupiah(rekapHarianData?.laporan_kas?.penerimaan_sibela)}</span></div>
                    <div className="flex justify-between"><span>4. LAIN-LAIN</span><span className="font-bold">{formatRupiah(rekapHarianData?.laporan_kas?.penerimaan_lain)}</span></div>
                    <div className="flex justify-between border-t pt-1 font-bold"><span>TOTAL KAS MASUK</span><span>{formatRupiah(rekapHarianData?.laporan_kas?.total_kas_masuk)}</span></div>
                  </div>
                </div>
                {/* Pengeluaran */}
                <div>
                  <div className="bg-slate-100 font-bold p-2 text-center border-b border-slate-300">PENGELUARAN</div>
                  <div className="p-2 space-y-1">
                    <div className="flex justify-between"><span>1. SIRELA</span><span className="font-bold">{formatRupiah(rekapHarianData?.laporan_kas?.pengeluaran_sibela)}</span></div>
                    <div className="flex justify-between"><span>2. PINJAMAN</span><span className="font-bold">{formatRupiah(rekapHarianData?.laporan_kas?.pengeluaran_pinjaman)}</span></div>
                    <div className="flex justify-between"><span>3. BIAYA OPERASIONAL</span><span className="font-bold">{formatRupiah(rekapHarianData?.laporan_kas?.pengeluaran_operasional)}</span></div>
                    <div className="flex justify-between"><span>4. LAIN-LAIN</span><span className="font-bold">{formatRupiah(rekapHarianData?.laporan_kas?.pengeluaran_lain)}</span></div>
                    <div className="flex justify-between border-t pt-1 font-bold"><span>TOTAL KAS KELUAR</span><span>{formatRupiah(rekapHarianData?.laporan_kas?.total_kas_keluar)}</span></div>
                  </div>
                </div>
              </div>
            </div>

            {/* 7. RINCIAN PECAHAN UANG TUNAI (KAS DISETOR) */}
            <div>
              <h3 className="font-bold text-slate-800 uppercase tracking-wider mb-2 bg-slate-100 p-2 rounded border border-slate-200">
                KAS DISETOR (RINCIAN PECAHAN UANG TUNAI)
              </h3>
              <div className="overflow-x-auto border border-slate-300 rounded">
                <table className="w-full border-collapse text-left min-w-[400px]">
                  <thead className="bg-slate-50 text-slate-700 font-bold uppercase">
                    <tr>
                      <th className="border-b border-r border-slate-300 p-2">RINCIAN</th>
                      <th className="border-b border-r border-slate-300 p-2">PECAHAN</th>
                      <th className="border-b border-r border-slate-300 p-2 text-center">JUMLAH (LEMBAR/KOIN)</th>
                      <th className="border-b border-slate-300 p-2 text-right">TOTAL (Rp)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {DENOMINATION_LIST.map((item) => {
                      const qty = Number(rekapHarianData?.rincian_pecahan?.[item.key] || 0);
                      const subtotal = qty * item.value;
                      return (
                        <tr key={item.key} className="border-b border-slate-200 last:border-b-0">
                          <td className="border-r border-slate-200 p-2 text-[11px] font-semibold text-slate-500 uppercase">{item.type}</td>
                          <td className="border-r border-slate-200 p-2 font-bold text-slate-800">{item.label}</td>
                          <td className="border-r border-slate-200 p-2 text-center font-mono font-bold text-slate-700">{qty}</td>
                          <td className="p-2 text-right font-mono font-bold text-slate-800">{formatRupiah(subtotal)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-amber-50/80 border-t-2 border-amber-300 font-black">
                    <tr>
                      <td colSpan={3} className="p-2.5 text-amber-900 uppercase">JUMLAH TOTAL KAS DISETOR</td>
                      <td className="p-2.5 text-right text-sm text-amber-800 font-mono">
                        {formatRupiah(rekapHarianData?.rincian_pecahan?.jumlah_total || 0)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* 8. KAS DISETOR & LEGAL TANDA TANGAN */}
            <div className="pt-4 border-t border-slate-300 flex flex-col sm:flex-row justify-between items-center sm:items-end gap-6">
              <div>
                <p className="font-bold text-slate-800 text-center sm:text-left">KAS DISETOR TOTAL: <span className="text-sm font-black text-sky-700">{formatRupiah(rekapHarianData?.rincian_pecahan?.jumlah_total || 0)}</span></p>
              </div>

              <div className="flex flex-wrap justify-center gap-8 sm:gap-12 text-center text-[11px] font-bold w-full sm:w-auto">
                <div>
                  <p className="mb-8 sm:mb-12">MARKETING / TELLER</p>
                  <p className="underline uppercase">{selectedUserObj ? selectedUserObj.nama : (rekapHarianData?.rincian_pecahan?.teller_name || 'Semua Marketing')}</p>
                </div>
                <div>
                  <p className="mb-8 sm:mb-12">MENGETAHUI</p>
                  <p className="underline uppercase">{rekapHarianData?.rincian_pecahan?.mengetahui_name || 'Koordinator'}</p>
                </div>
                <div>
                  <p className="mb-8 sm:mb-12">MANAGER CABANG</p>
                  <p className="underline uppercase">{rekapHarianData?.rincian_pecahan?.manager_name || 'Manager'}</p>
                </div>
              </div>
            </div>
          </div>
        ) : activeTab === 'mingguan' ? (
          /* Rekap Mingguan */
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-xs font-semibold text-slate-500 uppercase">TOTAL SETORAN TUNAI</span>
                <h3 className="text-base sm:text-lg font-bold text-emerald-700 mt-1">{formatRupiah(rekapMingguanData?.total_setoran)}</h3>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-xs font-semibold text-slate-500 uppercase">TOTAL PENARIKAN TUNAI (SIRELA)</span>
                <h3 className="text-base sm:text-lg font-bold text-rose-700 mt-1">{formatRupiah(rekapMingguanData?.total_penarikan)}</h3>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-xs font-semibold text-slate-500 uppercase">TOTAL TRANSAKSI SLIP</span>
                <h3 className="text-base sm:text-lg font-bold text-slate-800 mt-1">{rekapMingguanData?.total_transaksi_count || 0} Slip</h3>
              </div>
              <div className="bg-amber-50 p-4 rounded-xl border border-amber-200">
                <span className="text-xs font-bold text-amber-800 uppercase">TOTAL NOMINAL COLLECTOR</span>
                <h3 className="text-base sm:text-lg font-bold text-amber-900 mt-1">{formatRupiah(rekapMingguanData?.collector_total_nominal)}</h3>
              </div>
              <div className="bg-amber-50 p-4 rounded-xl border border-amber-200">
                <span className="text-xs font-bold text-amber-800 uppercase">TOTAL TRANSAKSI COLLECTOR</span>
                <h3 className="text-base sm:text-lg font-bold text-amber-900 mt-1">{rekapMingguanData?.collector_total_transaksi || 0} Transaksi</h3>
              </div>
              <div className="bg-sky-50 p-4 rounded-xl border border-sky-200">
                <span className="text-xs font-bold text-sky-800 uppercase">HASIL PENGENDAPAN</span>
                <h3 className="text-base sm:text-lg font-bold text-sky-900 mt-1">
                  {formatRupiah(
                    Number(rekapMingguanData?.collector_total_nominal || 0) - Number(rekapMingguanData?.total_penarikan || 0)
                  )}
                </h3>
                <span className="text-[10px] text-sky-700 block mt-0.5">Collector - Sirela Penarikan</span>
              </div>
              <div className="bg-sky-50 p-4 rounded-xl border border-sky-200">
                <span className="text-xs font-bold text-sky-800 uppercase">TARGET CANVASING</span>
                <h3 className="text-base sm:text-lg font-bold text-sky-700 mt-1">{rekapMingguanData?.total_survey_count || 0} Kali</h3>
              </div>
              <div className="bg-amber-100/70 p-4 rounded-xl border border-amber-300">
                <span className="text-xs font-black text-amber-900 uppercase">JUMLAH KUNJUNGAN</span>
                <h3 className="text-lg sm:text-xl font-black text-amber-700 mt-1">{rekapMingguanData?.total_kunjungan_count || 0} Kunjungan</h3>
              </div>
            </div>

            {/* Legal Tanda Tangan */}
            <div className="pt-6 border-t border-slate-300 flex flex-col sm:flex-row justify-end items-center sm:items-end gap-6">
              <div className="flex flex-wrap justify-center gap-8 sm:gap-12 text-center text-[11px] font-bold w-full sm:w-auto">
                <div>
                  <p className="mb-8 sm:mb-12">MARKETING / TELLER</p>
                  <p className="underline uppercase">{selectedUserObj ? selectedUserObj.nama : 'Semua Marketing'}</p>
                </div>
                <div>
                  <p className="mb-8 sm:mb-12">MENGETAHUI</p>
                  <p className="underline uppercase">Koordinator Kolektor</p>
                </div>
                <div>
                  <p className="mb-8 sm:mb-12">MANAGER CABANG</p>
                  <p className="underline uppercase">Manager Cabang</p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Rekap Bulanan */
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-xs font-semibold text-slate-500 uppercase">TOTAL SETORAN TUNAI</span>
                <h3 className="text-base sm:text-lg font-bold text-emerald-700 mt-1">{formatRupiah(rekapBulananData?.total_setoran)}</h3>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-xs font-semibold text-slate-500 uppercase">TOTAL PENARIKAN TUNAI (SIRELA)</span>
                <h3 className="text-base sm:text-lg font-bold text-rose-700 mt-1">{formatRupiah(rekapBulananData?.total_penarikan)}</h3>
              </div>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-xs font-semibold text-slate-500 uppercase">TOTAL TRANSAKSI SLIP</span>
                <h3 className="text-base sm:text-lg font-bold text-slate-800 mt-1">{rekapBulananData?.total_transaksi_count || 0} Slip</h3>
              </div>
              <div className="bg-amber-50 p-4 rounded-xl border border-amber-200">
                <span className="text-xs font-bold text-amber-800 uppercase">TOTAL NOMINAL COLLECTOR</span>
                <h3 className="text-base sm:text-lg font-bold text-amber-900 mt-1">{formatRupiah(rekapBulananData?.collector_total_nominal)}</h3>
              </div>
              <div className="bg-amber-50 p-4 rounded-xl border border-amber-200">
                <span className="text-xs font-bold text-amber-800 uppercase">TOTAL TRANSAKSI COLLECTOR</span>
                <h3 className="text-base sm:text-lg font-bold text-amber-900 mt-1">{rekapBulananData?.collector_total_transaksi || 0} Transaksi</h3>
              </div>
              <div className="bg-sky-50 p-4 rounded-xl border border-sky-200">
                <span className="text-xs font-bold text-sky-800 uppercase">HASIL PENGENDAPAN</span>
                <h3 className="text-base sm:text-lg font-bold text-sky-900 mt-1">
                  {formatRupiah(
                    Number(rekapBulananData?.collector_total_nominal || 0) - Number(rekapBulananData?.total_penarikan || 0)
                  )}
                </h3>
                <span className="text-[10px] text-sky-700 block mt-0.5">Collector - Sirela Penarikan</span>
              </div>
              <div className="bg-sky-50 p-4 rounded-xl border border-sky-200">
                <span className="text-xs font-bold text-sky-800 uppercase">TARGET CANVASING</span>
                <h3 className="text-base sm:text-lg font-bold text-sky-700 mt-1">{rekapBulananData?.total_survey_count || 0} Kali</h3>
              </div>
              <div className="bg-amber-100/70 p-4 rounded-xl border border-amber-300">
                <span className="text-xs font-black text-amber-900 uppercase">JUMLAH KUNJUNGAN</span>
                <h3 className="text-lg sm:text-xl font-black text-amber-700 mt-1">{rekapBulananData?.total_kunjungan_count || 0} Kunjungan</h3>
              </div>
            </div>

            {/* Legal Tanda Tangan */}
            <div className="pt-6 border-t border-slate-300 flex flex-col sm:flex-row justify-end items-center sm:items-end gap-6">
              <div className="flex flex-wrap justify-center gap-8 sm:gap-12 text-center text-[11px] font-bold w-full sm:w-auto">
                <div>
                  <p className="mb-8 sm:mb-12">MARKETING / TELLER</p>
                  <p className="underline uppercase">{selectedUserObj ? selectedUserObj.nama : 'Semua Marketing'}</p>
                </div>
                <div>
                  <p className="mb-8 sm:mb-12">MENGETAHUI</p>
                  <p className="underline uppercase">Koordinator Kolektor</p>
                </div>
                <div>
                  <p className="mb-8 sm:mb-12">MANAGER CABANG</p>
                  <p className="underline uppercase">Manager Cabang</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
