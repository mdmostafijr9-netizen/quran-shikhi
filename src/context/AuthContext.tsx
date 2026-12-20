import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  BOOTSTRAPPED_OWNER_EMAIL,
  OperationType,
  auth,
  db,
  emailToAdminId,
  googleProvider,
  handleFirestoreError,
} from '../lib/firebase';

export type AdminRole = 'super_admin' | 'admin' | 'agency' | 'none';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  role: AdminRole;
  roleLoading: boolean;
  isAuthorizedTeam: boolean;
  isAdminOrSuper: boolean;
  isSuperAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshRole: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [role, setRole] = useState<AdminRole>('none');
  const [roleLoading, setRoleLoading] = useState(false);

  const resolveRole = useCallback(async (currentUser: User | null) => {
    if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
      setRole('none');
      setRoleLoading(false);
      return;
    }

    const emailLower = currentUser.email.trim().toLowerCase();
    if (emailLower === BOOTSTRAPPED_OWNER_EMAIL) {
      setRole('super_admin');
      setRoleLoading(false);
      return;
    }

    setRoleLoading(true);
    const adminId = emailToAdminId(emailLower);
    const path = `admins/${adminId}`;
    try {
      const snap = await getDoc(doc(db, 'admins', adminId));
      if (snap.exists()) {
        const data = snap.data() as { role?: string; active?: boolean };
        if (data.active === true && (data.role === 'super_admin' || data.role === 'admin' || data.role === 'agency')) {
          setRole(data.role);
        } else {
          setRole('none');
        }
      } else {
        setRole('none');
      }
    } catch (error) {
      setRole('none');
      handleFirestoreError(error, OperationType.GET, path);
    } finally {
      setRoleLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      resolveRole(firebaseUser).catch(() => {
        // Error already logged via handleFirestoreError
      });
    });
    return unsubscribe;
  }, [resolveRole]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setRole('none');
  }, []);

  const refreshRole = useCallback(async () => {
    await resolveRole(auth.currentUser);
  }, [resolveRole]);

  const isSuperAdmin = role === 'super_admin';
  const isAdminOrSuper = role === 'super_admin' || role === 'admin';
  const isAuthorizedTeam = isAdminOrSuper || role === 'agency';

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        role,
        roleLoading,
        isAuthorizedTeam,
        isAdminOrSuper,
        isSuperAdmin,
        signInWithGoogle,
        signOut,
        refreshRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside FirebaseProvider');
  }
  return ctx;
}
