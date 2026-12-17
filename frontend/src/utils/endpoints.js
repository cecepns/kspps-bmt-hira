export const API_ENDPOINTS = {
  AUTH: {
    LOGIN: "/auth/login",
    PROFILE: "/auth/profile",
  },
  USERS: {
    LIST: "/users",
    CREATE: "/users",
    IMPORT_BATCH: "/users/import-batch",
    UPDATE: (id) => `/users/${id}`,
    DELETE: (id) => `/users/${id}`,
  },
  NASABAH: {
    LIST: "/nasabah",
    CREATE: "/nasabah",
    IMPORT_BATCH: "/nasabah/import-batch",
    ASSIGN_BATCH: "/nasabah/assign-batch",
    DELETE_BATCH: "/nasabah/delete-batch",
    UPDATE: (id) => `/nasabah/${id}`,
    DELETE: (id) => `/nasabah/${id}`,
  },
  TRANSAKSI: {
    LIST: "/transaksi",
    CREATE: "/transaksi",
    DELETE: (id) => `/transaksi/${id}`,
    SUMMARY_PENARIKAN: "/transaksi/summary-penarikan",
  },
  COLLECTOR: {
    LIST: "/collector",
    SUMMARY_TODAY: "/collector/summary-today",
    CREATE: "/collector",
    UPDATE: (id) => `/collector/${id}`,
    DELETE: (id) => `/collector/${id}`,
  },
  PROSPEK: {
    LIST: "/prospek",
    CREATE: "/prospek",
    UPDATE: (id) => `/prospek/${id}`,
    DELETE: (id) => `/prospek/${id}`,
  },
  TIDAK_TRANSAKSI: {
    LIST: "/tidak-transaksi",
    CREATE: "/tidak-transaksi",
    DELETE: (id) => `/tidak-transaksi/${id}`,
  },
  TIDAK_DIKUNJUNGI: {
    LIST: "/tidak-dikunjungi",
    CREATE: "/tidak-dikunjungi",
    DELETE: (id) => `/tidak-dikunjungi/${id}`,
  },
  SURVEY_PEMBIAYAAN: {
    LIST: "/survey-pembiayaan",
    CREATE: "/survey-pembiayaan",
    UPDATE: (id) => `/survey-pembiayaan/${id}`,
    DELETE: (id) => `/survey-pembiayaan/${id}`,
  },
  TARGET_CANVASING: {
    LIST: "/target-canvasing",
    CREATE: "/target-canvasing",
    UPDATE: (id) => `/target-canvasing/${id}`,
    DELETE: (id) => `/target-canvasing/${id}`,
  },
  LAPORAN_KAS: {
    GET: "/laporan-kas",
    SAVE: "/laporan-kas",
  },
  PECAHAN: {
    GET: "/pecahan",
    SAVE: "/pecahan",
  },
  REKAP: {
    HARIAN: "/rekap/harian",
    MINGGUAN: "/rekap/mingguan",
    BULANAN: "/rekap/bulanan",
  }
};
