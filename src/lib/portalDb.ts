export const MASTER_ADMIN_EMAIL = 'learninghubbd2126509574@gmail.com';

export function normalizePhoneDigits(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length >= 13) {
    return '0' + digits.slice(3);
  }
  if (!digits.startsWith('0') && digits.length === 10 && digits.startsWith('1')) {
    return '0' + digits;
  }
  return digits;
}

export async function hashAuthLookupKey(rawInput: string): Promise<string> {
  const normalized = rawInput.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export class DocumentReference {
  constructor(public collectionName: string, public id: string) {}
}

export class CollectionReference {
  constructor(public collectionName: string) {}
}

export interface QueryConstraint {
  type: 'where' | 'orderBy' | 'limit';
  field?: string;
  op?: string;
  value?: any;
  direction?: 'asc' | 'desc';
  count?: number;
}

export interface QueryRef {
  collectionName: string;
  constraints: QueryConstraint[];
  isQuery: true;
}

export const db = { __type: 'local-portal-db' } as const;

export const auth = {
  currentUser: null as { uid: string; email: string | null; displayName: string | null } | null,
};

export function collection(_db: any, path: string): CollectionReference {
  return new CollectionReference(path);
}

export function doc(_db: any, collectionPath: string, docId?: string): DocumentReference {
  return new DocumentReference(
    collectionPath,
    docId || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );
}

export function where(field: string, op: string, value: any): QueryConstraint {
  return { type: 'where', field, op, value };
}

export function orderBy(field: string, direction: 'asc' | 'desc' = 'asc'): QueryConstraint {
  return { type: 'orderBy', field, direction };
}

export function limit(count: number): QueryConstraint {
  return { type: 'limit', count };
}

export function query(colRef: CollectionReference | QueryRef, ...constraints: any[]): QueryRef {
  const existing = 'constraints' in colRef && Array.isArray(colRef.constraints) ? colRef.constraints : [];
  return {
    collectionName: colRef.collectionName,
    constraints: [...existing, ...constraints.filter((c) => c && c.type)],
    isQuery: true,
  };
}

export function increment(delta: number) {
  return { __op: 'increment', delta };
}

export function serverTimestamp() {
  return { __op: 'serverTimestamp' };
}

export function arrayUnion(...items: any[]) {
  return { __op: 'arrayUnion', items };
}

export function arrayRemove(...items: any[]) {
  return { __op: 'arrayRemove', items };
}

const STORE_CACHE_PREFIX = 'unity_portal_store_';

const DEFAULT_SETTINGS_MAP: Record<string, any> = {
  appConfig: { id: 'appConfig', accessPin: '1234' },
  support: {
    id: 'support',
    telegramUrl: 'https://t.me/unityearning',
    whatsappUrl: 'https://whatsapp.com/channel/0029VbB4RqI3mFY5nkzbCs0p',
    videoUrl: 'https://youtube.com',
    logoUrl: '',
  },
  globalNotice: { id: 'globalNotice', message: '', isActive: false },
  dataEntryConfig: { id: 'dataEntryConfig', isVideoRequired: true },
  customPopup: {
    id: 'customPopup',
    title: 'অফিশিয়াল জরুরি নোটিশ',
    message: '',
    buttonText: 'বুঝেছি / ঠিক আছে',
    isActive: false,
  },
};

function readLocalCollection(colName: string): any[] {
  try {
    if (colName === 'users') {
      const rawUsers = localStorage.getItem('unity_direct_users_mirror');
      return rawUsers ? JSON.parse(rawUsers) : [];
    }
    const raw = localStorage.getItem(`${STORE_CACHE_PREFIX}${colName}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
    if (colName === 'settings') {
      return Object.values(DEFAULT_SETTINGS_MAP);
    }
    return [];
  } catch {
    return colName === 'settings' ? Object.values(DEFAULT_SETTINGS_MAP) : [];
  }
}

function writeLocalCollection(colName: string, docs: any[]) {
  try {
    if (colName === 'users') {
      localStorage.setItem('unity_direct_users_mirror', JSON.stringify(docs));
    } else {
      localStorage.setItem(`${STORE_CACHE_PREFIX}${colName}`, JSON.stringify(docs));
    }
  } catch {}
}

function applyClientTransforms(existing: Record<string, any>, updates: Record<string, any>): Record<string, any> {
  const result: Record<string, any> = { ...existing };
  for (const [key, val] of Object.entries(updates || {})) {
    if (val && typeof val === 'object' && !Array.isArray(val) && '__op' in val) {
      if (val.__op === 'increment') {
        const cur = Number(result[key] || 0);
        const delta = Number(val.delta || 0);
        result[key] = Number((cur + delta).toFixed(4));
      } else if (val.__op === 'serverTimestamp') {
        result[key] = new Date().toISOString();
      } else if (val.__op === 'arrayUnion') {
        const curArr = Array.isArray(result[key]) ? result[key] : [];
        const items = Array.isArray(val.items) ? val.items : [];
        result[key] = Array.from(new Set([...curArr, ...items]));
      } else if (val.__op === 'arrayRemove') {
        const curArr = Array.isArray(result[key]) ? result[key] : [];
        const items = Array.isArray(val.items) ? val.items : [];
        result[key] = curArr.filter((x: any) => !items.includes(x));
      } else {
        result[key] = val;
      }
    } else {
      result[key] = val;
    }
  }
  return result;
}

function notifyDbChange(colName: string, docId?: string) {
  try {
    window.dispatchEvent(
      new CustomEvent('unity_portal_db_change', {
        detail: { collectionName: colName, id: docId },
      })
    );
  } catch {}
}

function syncActiveSessionUserIfMatched(uid: string, updatedUserDoc: any) {
  try {
    const rawSession = localStorage.getItem('unity_direct_portal_session');
    if (!rawSession || !updatedUserDoc) return;
    const parsed = JSON.parse(rawSession);
    if (parsed?.user?.uid === uid) {
      const mergedProfile = { ...parsed.profile, ...updatedUserDoc };
      localStorage.setItem(
        'unity_direct_portal_session',
        JSON.stringify({ user: parsed.user, profile: mergedProfile })
      );
      window.dispatchEvent(
        new CustomEvent('unity_portal_user_updated', { detail: { uid, profile: mergedProfile } })
      );
    }
  } catch {}
}

function applyQueryConstraints(docs: any[], constraints: QueryConstraint[]): any[] {
  let out = [...docs];
  for (const c of constraints) {
    if (c.type === 'where' && c.field) {
      out = out.filter((item) => {
        const v = item?.[c.field!];
        switch (c.op) {
          case '==':
            return v === c.value;
          case '!=':
            return v !== c.value;
          case 'in':
            return Array.isArray(c.value) && c.value.includes(v);
          case '>':
            return v > c.value;
          case '>=':
            return v >= c.value;
          case '<':
            return v < c.value;
          case '<=':
            return v <= c.value;
          default:
            return true;
        }
      });
    }
  }

  for (const c of constraints) {
    if (c.type === 'orderBy' && c.field) {
      const dir = c.direction === 'desc' ? -1 : 1;
      const field = c.field;
      out.sort((a, b) => {
        const av = a?.[field] ?? '';
        const bv = b?.[field] ?? '';
        if (av < bv) return -1 * dir;
        if (av > bv) return 1 * dir;
        return 0;
      });
    }
  }

  for (const c of constraints) {
    if (c.type === 'limit' && typeof c.count === 'number') {
      out = out.slice(0, c.count);
    }
  }
  return out;
}

function makeDocSnap(id: string, docData: any | null) {
  return {
    id,
    exists: () => Boolean(docData),
    data: () => (docData ? { ...docData } : undefined),
  };
}

function makeQuerySnap(colName: string, docsList: any[]) {
  const snaps = docsList.map((d) => makeDocSnap(d.id || d.uid || '', d));
  return {
    docs: snaps,
    empty: snaps.length === 0,
    size: snaps.length,
    forEach: (cb: (snap: any) => void) => snaps.forEach(cb),
    collectionName: colName,
  };
}

export async function getDoc(docRef: DocumentReference) {
  try {
    const res = await fetch(
      `/api/store/${encodeURIComponent(docRef.collectionName)}/${encodeURIComponent(docRef.id)}`
    );
    if (res.ok) {
      const payload = await res.json().catch(() => null);
      if (payload && typeof payload.exists === 'boolean') {
        if (payload.exists && payload.doc) {
          const list = readLocalCollection(docRef.collectionName);
          const idx = list.findIndex((r) => (r.id || r.uid) === docRef.id);
          if (idx >= 0) list[idx] = payload.doc;
          else list.unshift(payload.doc);
          writeLocalCollection(docRef.collectionName, list);
        }
        return makeDocSnap(docRef.id, payload.exists ? payload.doc : null);
      }
    }
  } catch {}

  if (docRef.collectionName === 'memberDirectory') {
    const users = readLocalCollection('users');
    const matched = users.find((u) => String(u.studentIdCode) === docRef.id);
    if (matched) {
      return makeDocSnap(docRef.id, {
        id: docRef.id,
        uid: matched.uid,
        studentIdCode: String(matched.studentIdCode),
        fullName: matched.fullName,
      });
    }
  }

  const local = readLocalCollection(docRef.collectionName).find(
    (r) => (r.id || r.uid) === docRef.id
  );
  if (!local && docRef.collectionName === 'settings' && DEFAULT_SETTINGS_MAP[docRef.id]) {
    return makeDocSnap(docRef.id, DEFAULT_SETTINGS_MAP[docRef.id]);
  }
  return makeDocSnap(docRef.id, local || null);
}

export const getDocFromServer = getDoc;

export async function getDocs(target: CollectionReference | QueryRef) {
  const colName = target.collectionName;
  const constraints = 'constraints' in target ? target.constraints : [];

  try {
    const res = await fetch(`/api/store/${encodeURIComponent(colName)}`);
    if (res.ok) {
      const payload = await res.json().catch(() => null);
      if (Array.isArray(payload?.docs)) {
        writeLocalCollection(colName, payload.docs);
        const filtered = applyQueryConstraints(payload.docs, constraints);
        return makeQuerySnap(colName, filtered);
      }
    }
  } catch {}

  const localDocs = readLocalCollection(colName);
  const filtered = applyQueryConstraints(localDocs, constraints);
  return makeQuerySnap(colName, filtered);
}

export async function addDoc(colRef: CollectionReference, data: any): Promise<DocumentReference> {
  const localId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const nowIso = new Date().toISOString();
  const payload = applyClientTransforms({ id: localId, createdAt: nowIso, updatedAt: nowIso }, data);

  try {
    const res = await fetch(`/api/store/${encodeURIComponent(colRef.collectionName)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, id: localId }),
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      const savedDoc = json?.doc || payload;
      const list = readLocalCollection(colRef.collectionName);
      writeLocalCollection(colRef.collectionName, [savedDoc, ...list.filter((r) => r.id !== savedDoc.id)]);
      notifyDbChange(colRef.collectionName, savedDoc.id);
      return new DocumentReference(colRef.collectionName, savedDoc.id);
    }
  } catch {}

  const list = readLocalCollection(colRef.collectionName);
  writeLocalCollection(colRef.collectionName, [payload, ...list]);
  notifyDbChange(colRef.collectionName, localId);
  return new DocumentReference(colRef.collectionName, localId);
}

export async function setDoc(
  docRef: DocumentReference,
  data: any,
  options?: { merge?: boolean }
): Promise<void> {
  const merge = Boolean(options?.merge);
  const nowIso = new Date().toISOString();

  const list = readLocalCollection(docRef.collectionName);
  const idx = list.findIndex((r) => (r.id || r.uid) === docRef.id);
  const base = merge && idx >= 0 ? list[idx] : { id: docRef.id };
  const nextLocal = applyClientTransforms(base, { ...data, id: docRef.id, updatedAt: nowIso });
  if (idx >= 0) list[idx] = nextLocal;
  else list.unshift(nextLocal);
  writeLocalCollection(docRef.collectionName, list);
  if (docRef.collectionName === 'users') {
    syncActiveSessionUserIfMatched(docRef.id, nextLocal);
  }
  notifyDbChange(docRef.collectionName, docRef.id);

  try {
    const res = await fetch(
      `/api/store/${encodeURIComponent(docRef.collectionName)}/${encodeURIComponent(docRef.id)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data, merge }),
      }
    );
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.doc) {
        const refreshed = readLocalCollection(docRef.collectionName);
        const rIdx = refreshed.findIndex((r) => (r.id || r.uid) === docRef.id);
        if (rIdx >= 0) refreshed[rIdx] = json.doc;
        else refreshed.unshift(json.doc);
        writeLocalCollection(docRef.collectionName, refreshed);
        if (docRef.collectionName === 'users') {
          syncActiveSessionUserIfMatched(docRef.id, json.doc);
        }
        notifyDbChange(docRef.collectionName, docRef.id);
      }
    }
  } catch {}
}

export async function updateDoc(docRef: DocumentReference, data: any): Promise<void> {
  const nowIso = new Date().toISOString();
  const list = readLocalCollection(docRef.collectionName);
  const idx = list.findIndex((r) => (r.id || r.uid) === docRef.id);
  const existing = idx >= 0 ? list[idx] : { id: docRef.id };
  const nextLocal = applyClientTransforms(existing, { ...data, updatedAt: nowIso });
  if (idx >= 0) list[idx] = nextLocal;
  else list.unshift(nextLocal);
  writeLocalCollection(docRef.collectionName, list);

  if (docRef.collectionName === 'users') {
    syncActiveSessionUserIfMatched(docRef.id, nextLocal);
  }
  notifyDbChange(docRef.collectionName, docRef.id);

  try {
    const res = await fetch(
      `/api/store/${encodeURIComponent(docRef.collectionName)}/${encodeURIComponent(docRef.id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }
    );
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.doc) {
        const refreshed = readLocalCollection(docRef.collectionName);
        const rIdx = refreshed.findIndex((r) => (r.id || r.uid) === docRef.id);
        if (rIdx >= 0) refreshed[rIdx] = json.doc;
        writeLocalCollection(docRef.collectionName, refreshed);
        if (docRef.collectionName === 'users') {
          syncActiveSessionUserIfMatched(docRef.id, json.doc);
        }
        notifyDbChange(docRef.collectionName, docRef.id);
      }
    }
  } catch {}
}

export async function deleteDoc(docRef: DocumentReference): Promise<void> {
  const list = readLocalCollection(docRef.collectionName);
  writeLocalCollection(
    docRef.collectionName,
    list.filter((r) => (r.id || r.uid) !== docRef.id)
  );
  notifyDbChange(docRef.collectionName, docRef.id);

  try {
    await fetch(
      `/api/store/${encodeURIComponent(docRef.collectionName)}/${encodeURIComponent(docRef.id)}`,
      { method: 'DELETE' }
    );
  } catch {}
}

export function onSnapshot(
  ref: DocumentReference | CollectionReference | QueryRef,
  callback: (snapshot: any) => void,
  _errorCallback?: (err: any) => void
): () => void {
  let active = true;

  const runFetch = async () => {
    if (!active) return;
    try {
      if (ref instanceof DocumentReference) {
        const snap = await getDoc(ref);
        if (active) callback(snap);
      } else {
        const snap = await getDocs(ref);
        if (active) callback(snap);
      }
    } catch (err) {
      if (active && _errorCallback) _errorCallback(err);
    }
  };

  runFetch();
  const interval = setInterval(runFetch, 8000);

  const handleDbChange = (e: Event) => {
    const custom = e as CustomEvent<{ collectionName?: string }>;
    if (!custom.detail?.collectionName || custom.detail.collectionName === ref.collectionName) {
      runFetch();
    }
  };

  window.addEventListener('unity_portal_db_change', handleDbChange);
  window.addEventListener('storage', runFetch);

  return () => {
    active = false;
    clearInterval(interval);
    window.removeEventListener('unity_portal_db_change', handleDbChange);
    window.removeEventListener('storage', runFetch);
  };
}
