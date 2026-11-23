import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  DirectAuthUser,
  DirectUserRecord,
  clearDirectSession,
  fetchDirectSessionProfile,
  getSavedDirectSession,
  saveDirectSession,
} from '../lib/directAuth';

export interface PortalAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface UserProfile {
  uid?: string;
  whatsappNumber: string;
  fullName: string;
  studentIdCode: string;
  email?: string;
  role: 'student' | 'admin';
  status: 'pending' | 'active' | 'blocked';
  balance: number;
  microjobPoints: number;
  assignedJob?: string;
  assignedJobs?: string[];
  preferredModules?: string[];
  courseCompleted?: boolean;
  companyJoinDate?: string;
  hasExperience?: boolean;
  hasSelectedWorkKnowledge?: boolean;
  hasCertificate?: boolean;
  certificateUrl?: string;
  passwordText?: string;
  teamLeaderName?: string;
  teamTrainerName?: string;
  photoUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

interface AuthContextType {
  user: PortalAuthUser | null;
  profile: UserProfile | null;
  loading: boolean;
  authNotice: string;
  clearAuthNotice: () => void;
  logout: () => Promise<void>;
  loginDirectUser: (directUser: DirectAuthUser, directProfile: UserProfile) => void;
  updateCurrentProfile: (partial: Partial<UserProfile>) => void;
  isAdminLogin: boolean;
  setAdminLogin: (isAdmin: boolean) => void;
  isPinUnlocked: boolean;
  setIsPinUnlocked: (unlocked: boolean) => void;
  lockPortal: () => void;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

const PIN_STORAGE_KEY = 'unity_earning_pin_unlocked';
const ADMIN_SESSION_KEY = 'unity_earning_admin_portal';

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [authState, setAuthState] = useState<{
    user: PortalAuthUser | null;
    profile: UserProfile | null;
    loading: boolean;
  }>(() => {
    const direct = getSavedDirectSession();
    if (direct) {
      return {
        user: direct.user,
        profile: direct.profile,
        loading: false,
      };
    }
    return {
      user: null,
      profile: null,
      loading: false,
    };
  });

  const [authNotice, setAuthNotice] = useState<string>('');
  const [isAdminLogin, setAdminLoginState] = useState<boolean>(() => {
    return sessionStorage.getItem(ADMIN_SESSION_KEY) === 'true';
  });
  const [isPinUnlocked, setIsPinUnlockedState] = useState<boolean>(() => {
    return sessionStorage.getItem(PIN_STORAGE_KEY) === 'true';
  });

  const setAdminLogin = React.useCallback((isAdmin: boolean) => {
    setAdminLoginState(isAdmin);
    if (isAdmin) {
      sessionStorage.setItem(ADMIN_SESSION_KEY, 'true');
    } else {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    }
  }, []);

  const setIsPinUnlocked = React.useCallback((unlocked: boolean) => {
    setIsPinUnlockedState(unlocked);
    if (unlocked) {
      sessionStorage.setItem(PIN_STORAGE_KEY, 'true');
    } else {
      sessionStorage.removeItem(PIN_STORAGE_KEY);
    }
  }, []);

  const lockPortal = React.useCallback(() => {
    setIsPinUnlocked(false);
  }, [setIsPinUnlocked]);

  const clearAuthNotice = React.useCallback(() => {
    setAuthNotice('');
  }, []);

  const loginDirectUser = React.useCallback(
    (directUser: DirectAuthUser, directProfile: UserProfile) => {
      const normalizedRecord: DirectUserRecord = {
        id: directUser.uid,
        uid: directUser.uid,
        fullName: directProfile.fullName || directUser.displayName || 'Member',
        whatsappNumber: directProfile.whatsappNumber || '',
        studentIdCode: directProfile.studentIdCode || '',
        email: directProfile.email || directUser.email || '',
        passwordText: directProfile.passwordText || '',
        teamLeaderName: directProfile.teamLeaderName || '',
        teamTrainerName: directProfile.teamTrainerName || '',
        role: directProfile.role || 'student',
        status: directProfile.status || 'active',
        assignedJob: directProfile.assignedJob || directProfile.assignedJobs?.[0] || 'typing',
        assignedJobs: directProfile.assignedJobs || ['typing'],
        preferredModules: directProfile.preferredModules || directProfile.assignedJobs || ['typing'],
        courseCompleted: directProfile.courseCompleted,
        companyJoinDate: directProfile.companyJoinDate,
        hasExperience: directProfile.hasExperience,
        hasSelectedWorkKnowledge: directProfile.hasSelectedWorkKnowledge,
        hasCertificate: directProfile.hasCertificate,
        certificateUrl: directProfile.certificateUrl,
        photoUrl: directProfile.photoUrl,
        balance: Number(directProfile.balance || 0),
        microjobPoints: Number(directProfile.microjobPoints || 0),
        createdAt: directProfile.createdAt || new Date().toISOString(),
        updatedAt: directProfile.updatedAt || new Date().toISOString(),
      };
      saveDirectSession(directUser, normalizedRecord);
      setAuthState({
        user: directUser,
        profile: normalizedRecord,
        loading: false,
      });
    },
    []
  );

  const updateCurrentProfile = React.useCallback((partial: Partial<UserProfile>) => {
    setAuthState((prev) => {
      if (!prev.user || !prev.profile) return prev;
      const merged = { ...prev.profile, ...partial };
      const saved = getSavedDirectSession();
      if (saved && saved.user.uid === prev.user.uid) {
        saveDirectSession(saved.user, { ...saved.profile, ...partial } as DirectUserRecord);
      }
      return { ...prev, profile: merged };
    });
  }, []);

  // Sync active direct session profile & listen for live balance/points updates from local/server store
  useEffect(() => {
    const syncSession = () => {
      const direct = getSavedDirectSession();
      if (!direct) return;

      fetchDirectSessionProfile(direct.user.uid).then((res) => {
        if (!res.found) {
          // Retain local direct session if registered locally without server entry
          return;
        }
        if (res.profile) {
          if (res.profile.status === 'blocked') {
            clearDirectSession();
            setAuthNotice(
              'আপনার অ্যাকাউন্টটি অ্যাডমিন কর্তৃক ডিঅ্যাক্টিভেট করা হয়েছে। বিস্তারিত জানতে সাপোর্টে যোগাযোগ করুন।'
            );
            setAuthState({ user: null, profile: null, loading: false });
            return;
          }
          saveDirectSession(direct.user, res.profile);
          setAuthState({
            user: direct.user,
            profile: res.profile,
            loading: false,
          });
        }
      });
    };

    syncSession();

    const handleUserUpdated = (e: Event) => {
      const custom = e as CustomEvent<{ uid?: string; profile?: UserProfile }>;
      const direct = getSavedDirectSession();
      if (!direct) return;
      if (custom.detail?.uid === direct.user.uid && custom.detail?.profile) {
        setAuthState({
          user: direct.user,
          profile: custom.detail.profile,
          loading: false,
        });
      }
    };

    const handleDbChange = (e: Event) => {
      const custom = e as CustomEvent<{ collectionName?: string }>;
      if (!custom.detail?.collectionName || custom.detail.collectionName === 'users') {
        syncSession();
      }
    };

    window.addEventListener('unity_portal_user_updated', handleUserUpdated);
    window.addEventListener('unity_portal_db_change', handleDbChange);

    return () => {
      window.removeEventListener('unity_portal_user_updated', handleUserUpdated);
      window.removeEventListener('unity_portal_db_change', handleDbChange);
    };
  }, []);

  const { user, profile, loading } = authState;

  const logout = React.useCallback(async () => {
    sessionStorage.removeItem('promo_shown_this_session');
    sessionStorage.removeItem('admin_popup_shown_this_session');
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
    clearDirectSession();
    setAdminLoginState(false);
    setAuthState({ user: null, profile: null, loading: false });
  }, []);

  const value = React.useMemo(
    () => ({
      user,
      profile,
      loading,
      authNotice,
      clearAuthNotice,
      logout,
      loginDirectUser,
      updateCurrentProfile,
      isAdminLogin,
      setAdminLogin,
      isPinUnlocked,
      setIsPinUnlocked,
      lockPortal,
    }),
    [
      user,
      profile,
      loading,
      authNotice,
      clearAuthNotice,
      logout,
      loginDirectUser,
      updateCurrentProfile,
      isAdminLogin,
      setAdminLogin,
      isPinUnlocked,
      setIsPinUnlocked,
      lockPortal,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
