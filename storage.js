import { createClient } from '@supabase/supabase-js';

// Configuration keys in localStorage
const STORAGE_KEYS = {
  DEVICE_ID: 'cloud_doc_device_id',
  SUPABASE_URL: 'cloud_doc_supabase_url',
  SUPABASE_ANON: 'cloud_doc_supabase_anon',
  SUPABASE_BUCKET: 'cloud_doc_supabase_bucket',
  LOCAL_FILES: 'cloud_doc_local_files_v1',
  RETENTION_SETTINGS: 'cloud_doc_retention_days',
  ADMIN_BRANCH: 'cloud_doc_admin_branch',
  CLIENT_BRANCH: 'cloud_doc_client_branch'
};

// Default Retention in days per type
export const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
const DEFAULT_RETENTION_DAYS = {
  default: 3,
  image: 3,
  pdf: 3
};

// Get Retention configuration
export function getRetentionSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.RETENTION_SETTINGS);
    return raw ? { ...DEFAULT_RETENTION_DAYS, ...JSON.parse(raw) } : { ...DEFAULT_RETENTION_DAYS };
  } catch {
    return { ...DEFAULT_RETENTION_DAYS };
  }
}

// Save Retention configuration
export function saveRetentionSettings(settings) {
  localStorage.setItem(STORAGE_KEYS.RETENTION_SETTINGS, JSON.stringify(settings));
}

// Calculate TTL duration in milliseconds for a file based on its mimeType
export function getTtlMsForMime(mimeType) {
  const settings = getRetentionSettings();
  let days = settings.default || 3;
  if (mimeType.startsWith('image/')) {
    days = settings.image || days;
  } else if (mimeType.includes('pdf')) {
    days = settings.pdf || days;
  }
  return days * 24 * 60 * 60 * 1000;
}

// Device ID management (Anonymous device identifier without login)
export function getOrCreateDeviceId() {
  let deviceId = localStorage.getItem(STORAGE_KEYS.DEVICE_ID);
  if (!deviceId) {
    const randomHex = Math.random().toString(36).substring(2, 7).toUpperCase();
    const timestampPart = Date.now().toString(36).slice(-3).toUpperCase();
    deviceId = `DEV-${randomHex}-${timestampPart}`;
    localStorage.setItem(STORAGE_KEYS.DEVICE_ID, deviceId);
  }
  return deviceId;
}

// Supabase Client Manager
class CloudStorageManager {
  constructor() {
    this.supabaseClient = null;
    this.bucketName = 'client-documents';
    this.isSupabaseConfigured = false;
    this.listeners = new Set();
    this.broadcastChannel = null;
    this.realtimeChannel = null;
    this.initSupabase();
    this.initRealtime();
  }

  initRealtime() {
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        this.broadcastChannel = new BroadcastChannel('cloud_doc_realtime_v1');
        this.broadcastChannel.onmessage = (event) => {
          this.notifyListeners(event.data);
        };
      }
    } catch (e) {
      console.warn('BroadcastChannel error:', e);
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEYS.LOCAL_FILES) {
          this.notifyListeners({ type: 'LOCAL_STORAGE_CHANGE' });
        }
      });
    }

    this.setupSupabaseRealtime();
  }

  setupSupabaseRealtime() {
    if (this.realtimeChannel) {
      try {
        this.supabaseClient?.removeChannel(this.realtimeChannel);
      } catch (e) {}
      this.realtimeChannel = null;
    }

    if (this.isSupabaseConfigured && this.supabaseClient) {
      try {
        this.realtimeChannel = this.supabaseClient
          .channel('realtime_uploaded_files')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'uploaded_files' },
            (payload) => {
              this.notifyListeners({ type: 'SUPABASE_CHANGE', payload });
            }
          )
          .subscribe();
      } catch (err) {
        console.warn('Supabase Realtime setup warning:', err);
      }
    }
  }

  notifyListeners(data) {
    this.listeners.forEach((cb) => {
      try {
        cb(data);
      } catch (e) {
        console.error('Error in change listener:', e);
      }
    });
  }

  broadcastChange(eventData) {
    this.notifyListeners(eventData);
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage(eventData);
      } catch (e) {}
    }
  }

  onFileChange(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  initSupabase() {
    const defaultUrl = 'https://vykjaggcgaajxjjwfddp.supabase.co';
    const defaultAnon = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ5a2phZ2djZ2FhanhqandmZGRwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE4MjM3MzEsImV4cCI6MjEwNzM5OTczMX0._AU7G4KewmTB23BTbSnx24Oj7CYzsBAzHW2SU-rwzHs';
    const defaultBucket = 'client-documents';

    const url = localStorage.getItem(STORAGE_KEYS.SUPABASE_URL) || defaultUrl;
    const anonKey = localStorage.getItem(STORAGE_KEYS.SUPABASE_ANON) || defaultAnon;
    const bucket = localStorage.getItem(STORAGE_KEYS.SUPABASE_BUCKET) || defaultBucket;
    this.bucketName = bucket;

    if (url && anonKey && url.startsWith('http')) {
      try {
        this.supabaseClient = createClient(url, anonKey);
        this.isSupabaseConfigured = true;
      } catch (err) {
        console.error('فشل تهيئة عميل Supabase:', err);
        this.supabaseClient = null;
        this.isSupabaseConfigured = false;
      }
    } else {
      this.supabaseClient = null;
      this.isSupabaseConfigured = false;
    }

    this.setupSupabaseRealtime();
  }

  saveSupabaseConfig(url, anonKey, bucket) {
    localStorage.setItem(STORAGE_KEYS.SUPABASE_URL, url.trim());
    localStorage.setItem(STORAGE_KEYS.SUPABASE_ANON, anonKey.trim());
    localStorage.setItem(STORAGE_KEYS.SUPABASE_BUCKET, (bucket || 'client-documents').trim());
    this.initSupabase();
  }

  resetToDemo() {
    localStorage.removeItem(STORAGE_KEYS.SUPABASE_URL);
    localStorage.removeItem(STORAGE_KEYS.SUPABASE_ANON);
    this.initSupabase();
  }

  getSupabaseConfig() {
    const defaultUrl = 'https://vykjaggcgaajxjjwfddp.supabase.co';
    const defaultAnon = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ5a2phZ2djZ2FhanhqandmZGRwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE4MjM3MzEsImV4cCI6MjEwNzM5OTczMX0._AU7G4KewmTB23BTbSnx24Oj7CYzsBAzHW2SU-rwzHs';
    return {
      url: localStorage.getItem(STORAGE_KEYS.SUPABASE_URL) || defaultUrl,
      anonKey: localStorage.getItem(STORAGE_KEYS.SUPABASE_ANON) || defaultAnon,
      bucket: localStorage.getItem(STORAGE_KEYS.SUPABASE_BUCKET) || 'client-documents',
      isConfigured: this.isSupabaseConfigured
    };
  }

  // Branch / Pharmacy Multi-Tenancy helpers
  normalizeBranchCode(raw) {
    const str = (raw ?? '').toString().trim();
    if (!str) return '741';
    if (str.toLowerCase() === 'all') return 'all';
    const digits = str.replace(/^[^0-9]+/, '').replace(/^0+(?=\d)/, '');
    if (digits && /^\d+$/.test(digits)) {
      return digits;
    }
    return str;
  }

  getClientBranch() {
    try {
      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search);
        const branchParam = urlParams.get('branch') || urlParams.get('b') || urlParams.get('pharmacy');
        if (branchParam) {
          const clean = this.normalizeBranchCode(branchParam);
          localStorage.setItem(STORAGE_KEYS.CLIENT_BRANCH, clean);
          return clean;
        }
        const stored = localStorage.getItem(STORAGE_KEYS.CLIENT_BRANCH);
        return stored ? this.normalizeBranchCode(stored) : '741';
      }
    } catch (e) {}
    return '741';
  }

  getAdminBranch() {
    try {
      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search);
        const branchParam = urlParams.get('branch') || urlParams.get('b') || urlParams.get('pharmacy');
        if (branchParam) {
          const clean = this.normalizeBranchCode(branchParam);
          localStorage.setItem(STORAGE_KEYS.ADMIN_BRANCH, clean);
          return clean;
        }
        const stored = localStorage.getItem(STORAGE_KEYS.ADMIN_BRANCH);
        return stored ? this.normalizeBranchCode(stored) : '741';
      }
    } catch (e) {}
    return '741';
  }

  setAdminBranch(branchId) {
    const clean = this.normalizeBranchCode(branchId);
    localStorage.setItem(STORAGE_KEYS.ADMIN_BRANCH, clean);
    if (clean !== 'all') {
      localStorage.setItem(STORAGE_KEYS.CLIENT_BRANCH, clean);
    }
    this.broadcastChange({ type: 'BRANCH_CHANGED', branchId: clean });
    return clean;
  }

  setClientBranch(branchId) {
    const clean = this.normalizeBranchCode(branchId);
    if (clean !== 'all') {
      localStorage.setItem(STORAGE_KEYS.CLIENT_BRANCH, clean);
    }
    return clean;
  }

  // Upload file (Supabase or LocalStorage Mock)
  async uploadFile(file, clientName = '', onProgress = () => {}, branchId = null) {
    const branch = this.normalizeBranchCode(branchId || this.getClientBranch() || '741');
    const deviceId = getOrCreateDeviceId();
    const sessionId = this.getSessionId();
    const now = Date.now();
    const mimeType = file.type || 'application/octet-stream';
    const ttlMs = getTtlMsForMime(mimeType);
    const expiresAt = now + ttlMs;
    const fileId = 'file_' + Math.random().toString(36).substring(2, 9) + '_' + now;

    if (this.isSupabaseConfigured && this.supabaseClient) {
      try {
        onProgress(20);
        const fileExt = file.name.split('.').pop();
        const safeName = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${fileExt}`;
        const storagePath = `${branch}/${deviceId}/${safeName}`;

        // 1. Upload to Supabase Storage
        const { error: storageError } = await this.supabaseClient.storage
          .from(this.bucketName)
          .upload(storagePath, file, {
            cacheControl: '3600',
            upsert: false
          });

        if (storageError) {
          throw new Error('خطأ في التخزين السحابي: ' + storageError.message);
        }

        onProgress(60);

        // Get public URL
        const { data: urlData } = this.supabaseClient.storage
          .from(this.bucketName)
          .getPublicUrl(storagePath);

        const publicUrl = urlData?.publicUrl || '';

        // 2. Insert record in DB (including branch_id)
        let insertData = {
          session_id: sessionId,
          device_id: deviceId,
          client_name: clientName || null,
          file_name: file.name,
          file_size: file.size,
          mime_type: mimeType,
          storage_path: storagePath,
          public_url: publicUrl,
          created_at: new Date(now).toISOString(),
          expires_at: new Date(expiresAt).toISOString(),
          branch_id: branch
        };

        let { data: record, error: dbError } = await this.supabaseClient
          .from('uploaded_files')
          .insert([insertData])
          .select()
          .single();

        // Graceful retry without branch_id if column does not exist yet in DB
        if (dbError && dbError.message && (dbError.message.includes('branch_id') || dbError.code === '42703')) {
          console.warn('عمود branch_id غير موجود بعد في Supabase، جاري المحاولة بدون العمود:', dbError.message);
          delete insertData.branch_id;
          const retryRes = await this.supabaseClient
            .from('uploaded_files')
            .insert([insertData])
            .select()
            .single();
          record = retryRes.data;
          dbError = retryRes.error;
        }

        if (dbError) {
          console.warn('تنبيه: تعذر التسجيل في جدول Supabase DB:', dbError.message);
        }

        onProgress(100);

        const savedRecord = {
          id: record?.id || fileId,
          sessionId,
          deviceId,
          clientName,
          fileName: file.name,
          fileSize: file.size,
          mimeType,
          url: publicUrl,
          createdAt: now,
          expiresAt,
          branchId: branch
        };

        this.saveLocalRecord(savedRecord);
        this.broadcastChange({ type: 'FILE_UPLOADED', file: savedRecord });
        return savedRecord;
      } catch (err) {
        console.error('Supabase upload error, fallback to local demo:', err);
        return await this.uploadLocalDemo(file, clientName, onProgress, branch);
      }
    } else {
      return await this.uploadLocalDemo(file, clientName, onProgress, branch);
    }
  }

  // Upload to local storage with Blob URL
  async uploadLocalDemo(file, clientName, onProgress, branchId = null) {
    onProgress(30);
    const branch = this.normalizeBranchCode(branchId || this.getClientBranch() || '741');
    const deviceId = getOrCreateDeviceId();
    const sessionId = this.getSessionId();
    const now = Date.now();
    const mimeType = file.type || 'application/octet-stream';
    const ttlMs = getTtlMsForMime(mimeType);
    const expiresAt = now + ttlMs;
    const fileId = 'file_' + Math.random().toString(36).substring(2, 9) + '_' + now;

    const dataUrl = await this.fileToDataUrl(file);
    onProgress(85);

    const record = {
      id: fileId,
      sessionId,
      deviceId,
      clientName: clientName || '',
      fileName: file.name,
      fileSize: file.size,
      mimeType,
      url: dataUrl,
      createdAt: now,
      expiresAt,
      branchId: branch
    };

    this.saveLocalRecord(record);
    this.broadcastChange({ type: 'FILE_UPLOADED', file: record });
    onProgress(100);
    return record;
  }

  fileToDataUrl(file) {
    return new Promise((resolve) => {
      if (file.size > 3 * 1024 * 1024) {
        resolve(URL.createObjectURL(file));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve(URL.createObjectURL(file));
      reader.readAsDataURL(file);
    });
  }

  // Retrieve files from Supabase or LocalStorage, filtering out expired files
  async getAllActiveFiles(targetBranch = null) {
    const now = Date.now();
    const rawBranch = targetBranch || (typeof window !== 'undefined' ? this.getAdminBranch() : null);
    const branch = rawBranch ? this.normalizeBranchCode(rawBranch) : null;

    if (this.isSupabaseConfigured && this.supabaseClient) {
      try {
        let query = this.supabaseClient
          .from('uploaded_files')
          .select('*')
          .gte('expires_at', new Date(now).toISOString());

        if (branch && branch !== 'all') {
          // If branch is 66, also include rows with NULL branch_id for seamless backward compatibility
          if (branch === '66') {
            query = query.or(`branch_id.eq.${branch},branch_id.is.null`);
          } else {
            query = query.eq('branch_id', branch);
          }
        }

        const { data, error } = await query.order('created_at', { ascending: false });

        const inferItemBranch = (item) => {
          if (item.branch_id) return this.normalizeBranchCode(item.branch_id);
          const sp = (item.storage_path || '').toString().trim();
          const parts = sp.split('/');
          if (parts.length >= 3 && parts[0] && !parts[0].startsWith('DEV-')) {
            return this.normalizeBranchCode(parts[0]);
          }
          return '66';
        };

        if (!error && data) {
          return data.map((item) => ({
            id: item.id,
            sessionId: item.session_id,
            deviceId: item.device_id,
            clientName: item.client_name || '',
            fileName: item.file_name,
            fileSize: item.file_size,
            mimeType: item.mime_type,
            url: item.public_url || '',
            createdAt: new Date(item.created_at).getTime(),
            expiresAt: item.expires_at ? new Date(item.expires_at).getTime() : new Date(item.created_at).getTime() + getTtlMsForMime(item.mime_type),
            branchId: inferItemBranch(item)
          }));
        } else if (error && (error.message.includes('branch_id') || error.code === '42703')) {
          // Fallback if branch_id column doesn't exist in DB yet: infer branch from storage_path and filter
          const fallback = await this.supabaseClient
            .from('uploaded_files')
            .select('*')
            .gte('expires_at', new Date(now).toISOString())
            .order('created_at', { ascending: false });

          if (!fallback.error && fallback.data) {
            let mapped = fallback.data.map((item) => ({
              id: item.id,
              sessionId: item.session_id,
              deviceId: item.device_id,
              clientName: item.client_name || '',
              fileName: item.file_name,
              fileSize: item.file_size,
              mimeType: item.mime_type,
              url: item.public_url || '',
              createdAt: new Date(item.created_at).getTime(),
              expiresAt: item.expires_at ? new Date(item.expires_at).getTime() : new Date(item.created_at).getTime() + getTtlMsForMime(item.mime_type),
              branchId: inferItemBranch(item)
            }));
            if (branch && branch !== 'all') {
              mapped = mapped.filter((item) => item.branchId === branch);
            }
            return mapped;
          }
        }
      } catch (err) {
        console.warn('تعذر جلب الملفات من Supabase، الاعتماد على التخزين المحلي:', err);
      }
    }

    const local = this.getLocalRecords();
    let validFiles = local.filter((item) => item.expiresAt > now);
    if (branch && branch !== 'all') {
      validFiles = validFiles.filter((item) => {
        const itemBranch = item.branchId || '66';
        return itemBranch === branch;
      });
    }
    if (validFiles.length !== local.length) {
      localStorage.setItem(STORAGE_KEYS.LOCAL_FILES, JSON.stringify(validFiles));
    }
    return validFiles.sort((a, b) => b.createdAt - a.createdAt);
  }

  // Get files uploaded by current device in this session
  async getClientFiles(branchId = null) {
    const branch = this.normalizeBranchCode(branchId || this.getClientBranch() || '741');
    const all = await this.getAllActiveFiles(branch);
    const deviceId = getOrCreateDeviceId();
    const sessionId = this.getSessionId();
    return all.filter((file) => file.deviceId === deviceId || file.sessionId === sessionId);
  }

  // Delete a specific file
  async deleteFile(fileId) {
    if (this.isSupabaseConfigured && this.supabaseClient) {
      try {
        await this.supabaseClient
          .from('uploaded_files')
          .delete()
          .eq('id', fileId);
      } catch (err) {
        console.warn('Supabase delete error:', err);
      }
    }

    const local = this.getLocalRecords();
    const filtered = local.filter((f) => f.id !== fileId);
    localStorage.setItem(STORAGE_KEYS.LOCAL_FILES, JSON.stringify(filtered));
    this.broadcastChange({ type: 'FILE_DELETED', fileId });
  }

  // Clean all expired files
  async purgeExpiredFiles() {
    const now = Date.now();
    const local = this.getLocalRecords();
    const valid = local.filter((f) => f.expiresAt > now);
    const purgedCount = local.length - valid.length;
    localStorage.setItem(STORAGE_KEYS.LOCAL_FILES, JSON.stringify(valid));

    if (this.isSupabaseConfigured && this.supabaseClient) {
      try {
        await this.supabaseClient
          .from('uploaded_files')
          .delete()
          .lt('expires_at', new Date(now).toISOString());
      } catch (err) {
        console.warn('Supabase purge error:', err);
      }
    }

    return purgedCount;
  }

  getLocalRecords() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.LOCAL_FILES);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  saveLocalRecord(record) {
    const records = this.getLocalRecords();
    const updated = [record, ...records.filter((r) => r.id !== record.id)];
    try {
      localStorage.setItem(STORAGE_KEYS.LOCAL_FILES, JSON.stringify(updated));
    } catch (e) {
      localStorage.setItem(STORAGE_KEYS.LOCAL_FILES, JSON.stringify(updated.slice(0, 20)));
    }
  }

  getSessionId() {
    let sid = sessionStorage.getItem('cloud_doc_session_id');
    if (!sid) {
      const urlParams = new URLSearchParams(window.location.search);
      sid = urlParams.get('session');
      if (!sid) {
        sid = 'SES-' + Math.random().toString(36).substring(2, 7).toUpperCase();
      }
      sessionStorage.setItem('cloud_doc_session_id', sid);
    }
    return sid;
  }

  seedDemoDataIfEmpty() {
    const existing = this.getLocalRecords();
    if (existing.length === 0) {
      const now = Date.now();
      const mockFiles = [
        {
          id: 'demo_1',
          sessionId: 'SES-A891',
          deviceId: 'DEV-C94K-92A',
          clientName: 'أحمد محمود',
          fileName: 'وثيقة_التأمين_الطبي_2026.pdf',
          fileSize: 1420500,
          mimeType: 'application/pdf',
          url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
          createdAt: now - 1000 * 60 * 60 * 18,
          expiresAt: now - 1000 * 60 * 60 * 18 + (3 * 24 * 60 * 60 * 1000)
        },
        {
          id: 'demo_2',
          sessionId: 'SES-B312',
          deviceId: 'DEV-889M-11X',
          clientName: 'خالد السعيد',
          fileName: 'صورة_رخصة_القيادة_والتأمين.jpg',
          fileSize: 2150400,
          mimeType: 'image/jpeg',
          url: 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=800&q=80',
          createdAt: now - 1000 * 60 * 60 * 42,
          expiresAt: now - 1000 * 60 * 60 * 42 + (3 * 24 * 60 * 60 * 1000)
        }
      ];
      localStorage.setItem(STORAGE_KEYS.LOCAL_FILES, JSON.stringify(mockFiles));
    }
  }
}

export const storageManager = new CloudStorageManager();
export const normalizeBranchCode = (raw) => storageManager.normalizeBranchCode(raw);
export const getClientBranch = () => storageManager.getClientBranch();
export const getAdminBranch = () => storageManager.getAdminBranch();
export const setAdminBranch = (branchId) => storageManager.setAdminBranch(branchId);
export const setClientBranch = (branchId) => storageManager.setClientBranch(branchId);
