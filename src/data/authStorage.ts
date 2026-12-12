export interface StoredUser {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  createdAt: number;
}

export interface AuthUserSession {
  name: string;
  email: string;
}

const USERS_DB_KEY = 'aimock_users_db_v1';
export const AUTH_SESSION_KEY = 'sim_auth_user';

/**
 * Deterministic SHA-256 password hashing (with fallback for non-secure contexts).
 */
export async function hashPassword(password: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic encoding if SubtleCrypto is unavailable
  let hash = 0;
  for (let i = 0; i < password.length; i++) {
    hash = (hash << 5) - hash + password.charCodeAt(i);
    hash |= 0;
  }
  return `fallback_${hash}`;
}

export function getRegisteredUsers(): StoredUser[] {
  try {
    const raw = localStorage.getItem(USERS_DB_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRegisteredUsers(users: StoredUser[]): void {
  localStorage.setItem(USERS_DB_KEY, JSON.stringify(users));
}

export async function registerUser(
  username: string,
  email: string,
  password: string
): Promise<{ ok: true; user: AuthUserSession } | { ok: false; error: string }> {
  const cleanUsername = username.trim();
  const cleanEmail = email.trim().toLowerCase();

  if (cleanUsername.length < 3) {
    return { ok: false, error: 'Username must be at least 3 characters.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }

  const users = getRegisteredUsers();

  const usernameExists = users.some(
    (u) => u.username.toLowerCase() === cleanUsername.toLowerCase()
  );
  if (usernameExists) {
    return { ok: false, error: `Username "${cleanUsername}" is already taken.` };
  }

  const emailExists = users.some((u) => u.email.toLowerCase() === cleanEmail);
  if (emailExists) {
    return { ok: false, error: `Email "${cleanEmail}" is already registered.` };
  }

  const passwordHash = await hashPassword(password);
  const newUser: StoredUser = {
    id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    username: cleanUsername,
    email: cleanEmail,
    passwordHash,
    createdAt: Date.now(),
  };

  saveRegisteredUsers([...users, newUser]);

  const session: AuthUserSession = {
    name: newUser.username,
    email: newUser.email,
  };
  localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));

  return { ok: true, user: session };
}

export async function verifyUserSignIn(
  usernameOrEmail: string,
  password: string
): Promise<{ ok: true; user: AuthUserSession } | { ok: false; error: string }> {
  const identifier = usernameOrEmail.trim().toLowerCase();
  if (!identifier || !password) {
    return { ok: false, error: 'Please enter both username and password.' };
  }

  const users = getRegisteredUsers();
  if (users.length === 0) {
    return {
      ok: false,
      error: 'No registered users found in database. Please Sign Up first.',
    };
  }

  const matchedUser = users.find(
    (u) =>
      u.username.toLowerCase() === identifier ||
      u.email.toLowerCase() === identifier
  );

  if (!matchedUser) {
    return {
      ok: false,
      error: 'Invalid username or password. Account not found.',
    };
  }

  const passwordHash = await hashPassword(password);
  if (matchedUser.passwordHash !== passwordHash) {
    return {
      ok: false,
      error: 'Invalid username or password. Verification failed.',
    };
  }

  const session: AuthUserSession = {
    name: matchedUser.username,
    email: matchedUser.email,
  };
  localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));

  return { ok: true, user: session };
}
