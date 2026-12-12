import React, { useState } from 'react';
import {
  registerUser,
  verifyUserSignIn,
  getRegisteredUsers,
} from '../data/authStorage';

interface AuthModalProps {
  onSuccess: (user: { name: string; email: string }) => void;
}

export default function AuthModal({ onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [username, setUsername] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [registeredCount, setRegisteredCount] = useState(() => getRegisteredUsers().length);

  const isSignUp = mode === 'signup';

  const switchMode = (nextMode: 'signin' | 'signup') => {
    setMode(nextMode);
    setStatusMessage(null);
    setPassword('');
    setConfirmPassword('');
    setRegisteredCount(getRegisteredUsers().length);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);

    if (isSignUp) {
      if (!username.trim() || !email.trim() || !password || !confirmPassword) {
        setStatusMessage({ text: 'ERROR: Please fill in all required Sign Up fields.', isError: true });
        return;
      }
      if (password !== confirmPassword) {
        setStatusMessage({ text: 'ERROR: Passwords do not match.', isError: true });
        return;
      }

      setLoading(true);
      setStatusMessage({ text: 'CREATING USER ACCOUNT IN DATABASE...', isError: false });

      const result = await registerUser(username, email, password);
      if (!result.ok) {
        setLoading(false);
        setStatusMessage({ text: `ERROR: ${result.error}`, isError: true });
        return;
      }

      setRegisteredCount(getRegisteredUsers().length);
      setStatusMessage({ text: 'ACCOUNT CREATED & VERIFIED. SIGNING IN...', isError: false });
      await new Promise((resolve) => setTimeout(resolve, 350));
      setLoading(false);
      onSuccess(result.user);
      return;
    }

    // Sign In verification against registered users database
    if (!identifier.trim() || !password) {
      setStatusMessage({ text: 'ERROR: Please enter both username/email and password.', isError: true });
      return;
    }

    setLoading(true);
    setStatusMessage({ text: 'VERIFYING CREDENTIALS AGAINST USER DATABASE...', isError: false });

    const result = await verifyUserSignIn(identifier, password);
    if (!result.ok) {
      setLoading(false);
      setStatusMessage({ text: `ERROR: ${result.error}`, isError: true });
      return;
    }

    setStatusMessage({ text: 'VERIFICATION SUCCESSFUL. ACCESS GRANTED.', isError: false });
    await new Promise((resolve) => setTimeout(resolve, 350));
    setLoading(false);
    onSuccess(result.user);
  };

  return (
    <div style={styles.overlay} id="auth-modal-container">
      <div className="glass-panel glow-blue" style={styles.card}>
        <div style={styles.header}>
          <div style={styles.logoBadge}>AI</div>
          <h2 style={styles.title}>{isSignUp ? 'Create Candidate Account' : 'Candidate Sign In'}</h2>
          <p style={styles.subtitle}>AI Interview Simulator // Auth Verification</p>
        </div>

        <div style={styles.tabContainer}>
          <button
            id="auth-toggle-login-tab"
            type="button"
            className="cyber-font"
            style={{
              ...styles.tabBtn,
              borderBottomColor: !isSignUp ? 'var(--neon-cyan)' : 'transparent',
              color: !isSignUp ? 'var(--neon-cyan)' : 'var(--text-muted)',
            }}
            onClick={() => switchMode('signin')}
            disabled={loading}
          >
            Sign In
          </button>
          <button
            id="auth-toggle-register-tab"
            type="button"
            className="cyber-font"
            style={{
              ...styles.tabBtn,
              borderBottomColor: isSignUp ? 'var(--neon-pink)' : 'transparent',
              color: isSignUp ? 'var(--neon-pink)' : 'var(--text-muted)',
            }}
            onClick={() => switchMode('signup')}
            disabled={loading}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} style={styles.form}>
          {isSignUp ? (
            <>
              <div style={styles.inputGroup}>
                <label htmlFor="auth-username-input" style={styles.label} className="cyber-font">
                  Username
                </label>
                <input
                  id="auth-username-input"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. alanturing"
                  style={styles.input}
                  disabled={loading}
                  required
                />
              </div>

              <div style={styles.inputGroup}>
                <label htmlFor="auth-email-input" style={styles.label} className="cyber-font">
                  Email Address
                </label>
                <input
                  id="auth-email-input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="candidate@example.com"
                  style={styles.input}
                  disabled={loading}
                  required
                />
              </div>
            </>
          ) : (
            <div style={styles.inputGroup}>
              <label htmlFor="auth-identifier-input" style={styles.label} className="cyber-font">
                Username or Email
              </label>
              <input
                id="auth-identifier-input"
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Enter your registered username or email"
                style={styles.input}
                disabled={loading}
                required
              />
            </div>
          )}

          <div style={styles.inputGroup}>
            <div style={styles.labelRow}>
              <label htmlFor="auth-password-input" style={styles.label} className="cyber-font">
                Password
              </label>
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                style={styles.toggleVisibilityBtn}
                className="cyber-font"
                tabIndex={-1}
              >
                {showPassword ? 'HIDE' : 'SHOW'}
              </button>
            </div>
            <input
              id="auth-password-input"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isSignUp ? 'Minimum 6 characters' : 'Enter your password'}
              style={styles.input}
              disabled={loading}
              required
            />
          </div>

          {isSignUp && (
            <div style={styles.inputGroup}>
              <label htmlFor="auth-confirm-password-input" style={styles.label} className="cyber-font">
                Confirm Password
              </label>
              <input
                id="auth-confirm-password-input"
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                style={styles.input}
                disabled={loading}
                required
              />
            </div>
          )}

          {statusMessage && (
            <div
              id="auth-log-message"
              style={{
                ...styles.terminalLog,
                borderColor: statusMessage.isError
                  ? 'rgba(217, 70, 239, 0.35)'
                  : 'rgba(129, 140, 248, 0.25)',
                color: statusMessage.isError ? 'var(--neon-pink)' : 'var(--neon-cyan)',
              }}
            >
              <span style={styles.cursor} className="cyber-font">&gt;</span> {statusMessage.text}
            </div>
          )}

          <button
            id="auth-submit-btn"
            type="submit"
            className={`btn-cyber ${isSignUp ? 'btn-cyber-pink' : 'btn-cyber-cyan'}`}
            style={styles.submitBtn}
            disabled={loading}
          >
            {loading ? (
              <span style={styles.loaderSpinner}></span>
            ) : isSignUp ? (
              'SIGN UP'
            ) : (
              'SIGN IN'
            )}
          </button>
        </form>

        <div style={styles.switchPromptRow}>
          <span style={styles.switchPromptText}>
            {isSignUp ? 'Already have an account?' : 'New candidate?'}
          </span>
          <button
            type="button"
            onClick={() => switchMode(isSignUp ? 'signin' : 'signup')}
            style={{
              ...styles.switchPromptLink,
              color: isSignUp ? 'var(--neon-cyan)' : 'var(--neon-pink)',
            }}
            className="cyber-font"
            disabled={loading}
          >
            {isSignUp ? 'Sign In' : 'Sign Up'}
          </button>
        </div>

        <div style={styles.footer}>
          <span style={styles.footerText}>
            Verified User Database Active // Registered Users: {registeredCount}
          </span>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(3, 3, 6, 0.85)',
    zIndex: 9999,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '20px',
    backdropFilter: 'blur(16px)',
  },
  card: {
    width: '100%',
    maxWidth: '460px',
    padding: '36px',
    backgroundColor: 'rgba(10, 10, 18, 0.75)',
    backdropFilter: 'blur(20px)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '16px',
    boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
  },
  header: {
    textAlign: 'center',
    marginBottom: '24px',
  },
  logoBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '50px',
    height: '50px',
    borderRadius: '12px',
    border: '1.5px solid var(--neon-cyan)',
    boxShadow: '0 0 15px rgba(129, 140, 248, 0.2)',
    backgroundColor: 'rgba(129, 140, 248, 0.05)',
    color: 'var(--neon-cyan)',
    fontFamily: 'var(--font-title)',
    fontSize: '20px',
    fontWeight: 'bold',
    marginBottom: '12px',
  },
  title: {
    fontSize: '20px',
    color: '#fff',
    marginBottom: '6px',
  },
  subtitle: {
    fontSize: '11px',
    color: 'var(--text-muted)',
    textTransform: 'uppercase',
    letterSpacing: '0.15em',
  },
  tabContainer: {
    display: 'flex',
    borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
    marginBottom: '24px',
  },
  tabBtn: {
    flex: 1,
    padding: '12px',
    background: 'none',
    border: 'none',
    borderBottom: '2px solid transparent',
    cursor: 'pointer',
    fontSize: '13px',
    fontWeight: '600',
    transition: 'all 0.3s ease',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  inputGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  labelRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: '10px',
    color: 'var(--text-muted)',
    letterSpacing: '0.05em',
  },
  toggleVisibilityBtn: {
    background: 'none',
    border: 'none',
    color: 'var(--neon-cyan)',
    fontSize: '10px',
    cursor: 'pointer',
    letterSpacing: '0.06em',
    padding: 0,
  },
  input: {
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: '8px',
    padding: '12px 14px',
    color: '#fff',
    fontSize: '14px',
    outline: 'none',
    transition: 'all 0.3s ease',
    fontFamily: 'var(--font-sans)',
  },
  terminalLog: {
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    border: '1px solid rgba(255, 255, 255, 0.05)',
    borderRadius: '4px',
    padding: '10px',
    marginTop: '6px',
    lineHeight: '1.4',
    letterSpacing: '0.05em',
  },
  cursor: {
    animation: 'audioWavePulse 0.8s steps(2, start) infinite',
    marginRight: '4px',
  },
  submitBtn: {
    width: '100%',
    height: '46px',
    marginTop: '8px',
  },
  loaderSpinner: {
    display: 'inline-block',
    width: '20px',
    height: '20px',
    border: '2px solid rgba(255, 255, 255, 0.3)',
    borderTopColor: '#fff',
    borderRadius: '50%',
    animation: 'spinSlow 1s linear infinite',
  },
  switchPromptRow: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    gap: '8px',
    marginTop: '18px',
  },
  switchPromptText: {
    fontSize: '12px',
    color: 'var(--text-muted)',
  },
  switchPromptLink: {
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    fontSize: '12px',
    textDecoration: 'underline',
    padding: 0,
  },
  footer: {
    marginTop: '16px',
    textAlign: 'center',
  },
  footerText: {
    fontSize: '9px',
    color: 'rgba(255, 255, 255, 0.25)',
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
  },
};
