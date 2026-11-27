import { useAuth, useClerk, useSignIn, useSignUp } from '@clerk/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Loader2, Mail } from 'lucide-react';
import type { AppRoute, NavigateOptions } from '../types';
import {
  consumePendingCheckoutTier,
  normalizePlanTier,
  setPendingCheckoutTier,
} from '../utils/paddleCheckout';
import { getActivePendingCreation } from '../utils/pendingCreation';
import { BrandLogo } from './BrandLogo';

interface AuthPlaceholderProps {
  mode: 'signup' | 'login';
  promptDraft: string;
  selectedPlan: string | null;
  clerkConfigured: boolean;
  clerkPublishableKey: string | null;
  emailDeliveryConfigured: boolean;
  configLoaded?: boolean;
  isPasswordRecovery?: boolean;
  onPasswordRecoveryComplete?: () => void;
  onSessionUpdated: () => Promise<void>;
  onNavigate: (to: AppRoute, options?: NavigateOptions) => void;
}

type AuthStep =
  | 'email-signin'
  | 'password-signin'
  | 'check-inbox'
  | 'password-signup'
  | 'password-reset'
  | 'update-password';

type VerifyContext = 'signin' | 'signup' | 'reset-password' | 'mfa';

const OTP_LENGTH = 6;
const DEFAULT_RETRY_WAIT_SECONDS = 60;
const MAX_VERIFY_ATTEMPTS = 5;
const MIN_PASSWORD_LENGTH = 8;

function isValidEmailAddress(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

function formatCodeExpiryText(ttlSeconds: number | null): string {
  if (typeof ttlSeconds !== 'number' || !Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
    return 'This code expires automatically after a short time.';
  }
  const rounded = Math.round(ttlSeconds);
  if (rounded >= 60 && rounded % 60 === 0) {
    const minutes = rounded / 60;
    return `This code expires in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
  }
  if (rounded > 60) {
    const minutes = Math.floor(rounded / 60);
    const seconds = rounded % 60;
    return `This code expires in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} and ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`;
  }
  return `This code expires in ${rounded} ${rounded === 1 ? 'second' : 'seconds'}.`;
}

interface ClerkErrorLike {
  code?: string;
  message?: string;
  longMessage?: string;
  status?: number;
}

function isRateLimitError(rawMessage: string, code?: string, status?: number): boolean {
  const lower = rawMessage.toLowerCase();
  return (
    status === 429 ||
    code === 'too_many_requests' ||
    lower.includes('too many') ||
    lower.includes('rate limit') ||
    lower.includes('try again later')
  );
}

function formatClerkAuthError(
  error: ClerkErrorLike | string | null | undefined,
  context:
    | 'send-otp'
    | 'verify-otp'
    | 'password-signin'
    | 'password-signup'
    | 'password-reset'
    | 'update-password',
): string {
  const code = typeof error === 'object' && error ? error.code || '' : '';
  const status = typeof error === 'object' && error ? error.status : undefined;
  const rawMessage =
    typeof error === 'string'
      ? error
      : error?.longMessage || error?.message || '';
  const lower = rawMessage.toLowerCase();

  if (isRateLimitError(rawMessage, code, status)) {
    if (context === 'password-reset') {
      return 'Please wait a moment before requesting another reset code.';
    }
    return 'Please wait a moment before requesting another code.';
  }

  if (code === 'verification_expired' || lower.includes('expired')) {
    return 'This verification code has expired. Please resend a new code.';
  }

  if (
    code === 'form_code_incorrect' ||
    code === 'verification_failed' ||
    lower.includes('incorrect') && context === 'verify-otp' ||
    (context === 'verify-otp' && (lower.includes('invalid') || lower.includes('code')))
  ) {
    return 'That code is invalid or has expired. Please check it or resend a new code.';
  }

  if (
    code === 'form_password_incorrect' ||
    code === 'form_identifier_not_found' ||
    lower.includes('password is incorrect') ||
    lower.includes('invalid credentials') ||
    (context === 'password-signin' && lower.includes("couldn't find your account"))
  ) {
    return 'Incorrect email or password. Please check your credentials and try again.';
  }

  if (code === 'form_identifier_exists' || lower.includes('already exists') || lower.includes('is taken')) {
    return 'An account with this email already exists. Sign in with your password or an email verification code.';
  }

  if (
    code === 'form_password_pwned' ||
    code === 'form_password_length_too_short' ||
    code === 'form_password_not_strong_enough' ||
    lower.includes('password must be') ||
    lower.includes('at least') && lower.includes('characters')
  ) {
    return rawMessage || `Password must be at least ${MIN_PASSWORD_LENGTH} characters long and stronger.`;
  }

  if (code === 'form_param_format_invalid' || (lower.includes('email') && lower.includes('invalid'))) {
    return 'Please enter a valid email address.';
  }

  if (
    lower.includes('fetch') ||
    lower.includes('network') ||
    lower.includes('timeout') ||
    lower.includes('connection')
  ) {
    return 'Unable to connect right now. Please check your connection and try again.';
  }

  if (rawMessage && rawMessage.length < 180) {
    return rawMessage;
  }

  switch (context) {
    case 'send-otp':
      return "We couldn't send your verification code right now. Please try again.";
    case 'verify-otp':
      return "We couldn't verify that code. Please check it or resend a new code.";
    case 'password-signin':
      return "We couldn't sign you in right now. Please try again.";
    case 'password-signup':
      return "We couldn't create your account right now. Please try again.";
    case 'password-reset':
      return "We couldn't send reset instructions right now. Please try again.";
    case 'update-password':
      return "We couldn't update your password right now. Please try again.";
  }
}

function resolveInitialStep(isPasswordRecovery: boolean): AuthStep {
  if (isPasswordRecovery) return 'update-password';
  if (typeof window === 'undefined') return 'email-signin';
  const queryMode = new URLSearchParams(window.location.search).get('mode');
  if (queryMode === 'update-password') return 'update-password';
  if (queryMode === 'password') return 'password-signin';
  if (queryMode === 'password-signup') return 'password-signup';
  if (queryMode === 'reset') return 'password-reset';
  return 'email-signin';
}

const RATE_LIMIT_SEND_MESSAGE = 'Please wait a moment before requesting another code.';
const RATE_LIMIT_RESET_MESSAGE = 'Please wait a moment before requesting another reset code.';

interface DeliveryStatusApiResponse {
  emailDeliveryConfigured?: boolean;
  clerkConfigured?: boolean;
  lastDelivery?: {
    status: 'sent' | 'failed';
    ttlSeconds: number | null;
    templateSlug: string | null;
    errorMessage: string | null;
    updatedAt: number;
  } | null;
}

async function checkEmailDeliveryStatus(
  targetEmail: string,
  startedAtMs: number,
): Promise<{ failedError: string | null; ttlSeconds: number | null }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, 350));
    }
    try {
      const res = await fetch(
        `/api/auth/delivery-status?email=${encodeURIComponent(targetEmail)}`,
        { credentials: 'include' },
      );
      if (!res.ok) continue;
      const data = (await res.json()) as DeliveryStatusApiResponse;
      if (data.emailDeliveryConfigured === false) {
        return {
          failedError:
            'Email verification delivery is not configured on the server yet. Please configure Resend and Clerk webhook signing before requesting verification codes.',
          ttlSeconds: null,
        };
      }
      const delivery = data.lastDelivery;
      if (delivery && delivery.updatedAt >= startedAtMs - 5000) {
        if (delivery.status === 'failed') {
          return {
            failedError:
              delivery.errorMessage ||
              "We couldn't deliver your verification email right now. Please try again.",
            ttlSeconds: delivery.ttlSeconds ?? null,
          };
        }
        return {
          failedError: null,
          ttlSeconds: delivery.ttlSeconds ?? null,
        };
      }
    } catch {
      // Transient check error; allow loop to retry briefly
    }
  }
  return { failedError: null, ttlSeconds: null };
}

function ClerkAuthFlow({
  promptDraft,
  selectedPlan,
  clerkConfigured,
  emailDeliveryConfigured,
  configLoaded = true,
  isPasswordRecovery = false,
  onPasswordRecoveryComplete,
  onSessionUpdated,
  onNavigate,
}: Omit<AuthPlaceholderProps, 'clerkPublishableKey'>) {
  const clerk = useClerk();
  const { getToken } = useAuth();
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();

  const [step, setStep] = useState<AuthStep>(() => resolveInitialStep(isPasswordRecovery));
  const [verifyContext, setVerifyContext] = useState<VerifyContext>('signin');
  const [email, setEmail] = useState('');
  const [sentEmail, setSentEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);
  const [resetSubmitting, setResetSubmitting] = useState(false);

  const [resendCooldown, setResendCooldown] = useState(0);
  const [codeTtlSeconds, setCodeTtlSeconds] = useState<number | null>(null);
  const [codeExpiresAt, setCodeExpiresAt] = useState<number | null>(null);
  const [codeExpiredLocally, setCodeExpiredLocally] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);

  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const submitLockRef = useRef(false);
  const rateLimitedEmailRef = useRef<string | null>(null);

  const urlParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const urlPlan = urlParams?.get('plan') ?? null;
  const effectivePlan = normalizePlanTier(selectedPlan) ?? normalizePlanTier(urlPlan);

  useEffect(() => {
    if (effectivePlan) {
      setPendingCheckoutTier(effectivePlan);
    }
  }, [effectivePlan]);

  useEffect(() => {
    if (isPasswordRecovery) {
      setStep('update-password');
      setErrorMsg('');
      setStatusMsg('');
    }
  }, [isPasswordRecovery]);

  // Clear ephemeral auth inputs on unmount
  useEffect(() => {
    return () => {
      setOtpCode('');
      setPassword('');
      setNewPassword('');
      setConfirmPassword('');
    };
  }, []);

  // Retry countdown ticker when rate-limited
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => {
        if (prev <= 1) {
          rateLimitedEmailRef.current = null;
          setErrorMsg((curr) =>
            curr === RATE_LIMIT_SEND_MESSAGE || curr === RATE_LIMIT_RESET_MESSAGE ? '' : curr,
          );
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  // Accurate local expiration timer only when Clerk's ttl_requested was observed
  useEffect(() => {
    if (!codeExpiresAt || step !== 'check-inbox') return;
    const checkExpiry = () => {
      if (Date.now() >= codeExpiresAt) {
        setCodeExpiredLocally(true);
      }
    };
    checkExpiry();
    const timer = window.setInterval(checkExpiry, 1000);
    return () => window.clearInterval(timer);
  }, [codeExpiresAt, step]);

  const activePending = getActivePendingCreation();
  const effectivePrompt = promptDraft || activePending?.prompt || '';

  const navigateAfterAuth = useCallback(() => {
    const checkoutTier = effectivePlan ?? consumePendingCheckoutTier();
    if (checkoutTier) {
      consumePendingCheckoutTier();
      onNavigate('/app/upgrade', {
        selectedPlan: checkoutTier,
        query: `?plan=${encodeURIComponent(checkoutTier)}&checkout=1`,
      });
      return;
    }
    onNavigate('/app/create', { promptDraft: effectivePrompt });
  }, [effectivePlan, effectivePrompt, onNavigate]);

  const syncBackendSession = useCallback(
    async (sendWelcome: boolean) => {
      let token: string | null = null;
      for (let i = 0; i < 4; i++) {
        token = (await clerk.session?.getToken().catch(() => null)) ?? (await getToken().catch(() => null));
        if (token) break;
        await new Promise((resolve) => window.setTimeout(resolve, 120));
      }
      if (!token) {
        throw new Error('Unable to establish your application session right now.');
      }
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        credentials: 'include',
        body: JSON.stringify({ sendWelcome }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Unable to complete sign-in right now. Please try again.');
      }
      await onSessionUpdated();
    },
    [clerk, getToken, onSessionUpdated],
  );

  const switchStep = (nextStep: AuthStep) => {
    setErrorMsg('');
    setStatusMsg('');
    setPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowNewPassword(false);
    setOtpCode('');
    setStep(nextStep);

    window.requestAnimationFrame(() => {
      if (
        nextStep === 'email-signin' ||
        nextStep === 'password-signup' ||
        nextStep === 'password-reset'
      ) {
        emailInputRef.current?.focus();
      } else if (nextStep === 'password-signin') {
        if (email.trim() && isValidEmailAddress(email.trim())) {
          passwordInputRef.current?.focus();
        } else {
          emailInputRef.current?.focus();
        }
      } else if (nextStep === 'check-inbox') {
        codeInputRef.current?.focus();
      }
    });
  };

  const enterCheckInbox = (
    targetEmail: string,
    context: VerifyContext,
    ttlSeconds: number | null,
    isResend: boolean,
  ) => {
    rateLimitedEmailRef.current = null;
    setResendCooldown(0);
    setVerifyContext(context);
    setSentEmail(targetEmail);
    setOtpCode('');
    setFailedAttempts(0);
    setCodeExpiredLocally(false);
    setCodeTtlSeconds(ttlSeconds);
    setCodeExpiresAt(ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null);
    setStep('check-inbox');

    if (isResend) {
      setStatusMsg('A fresh 6-digit verification code has been sent.');
    }

    window.requestAnimationFrame(() => {
      codeInputRef.current?.focus();
    });
  };

  const requestEmailCode = async (
    targetEmail: string,
    isResend: boolean,
    preferredContext: VerifyContext = 'signin',
  ) => {
    if (submitLockRef.current) return;

    const trimmed = targetEmail.trim().toLowerCase();
    if (!trimmed || !isValidEmailAddress(trimmed)) {
      setStatusMsg('');
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if (resendCooldown > 0 && rateLimitedEmailRef.current === trimmed) {
      setStatusMsg('');
      setErrorMsg(
        preferredContext === 'reset-password' ? RATE_LIMIT_RESET_MESSAGE : RATE_LIMIT_SEND_MESSAGE,
      );
      return;
    }

    if (!clerkConfigured) {
      setStatusMsg('');
      setErrorMsg('Authentication is not configured yet. Please check Clerk configuration.');
      return;
    }

    if (!emailDeliveryConfigured) {
      setStatusMsg('');
      setErrorMsg(
        'Email verification delivery is not configured yet (Resend + Clerk webhook). Use a password instead once an account exists, or complete Resend webhook setup first.',
      );
      return;
    }

    setErrorMsg('');
    setStatusMsg('');
    submitLockRef.current = true;
    if (preferredContext === 'reset-password') {
      setResetSubmitting(true);
    } else {
      setSendingCode(true);
    }

    const startedAtMs = Date.now();

    try {
      let resolvedContext: VerifyContext = preferredContext;

      if (preferredContext === 'reset-password') {
        await signIn.reset().catch(() => {});
        const createRes = await signIn.create({ identifier: trimmed });
        if (createRes.error) {
          if (isRateLimitError(createRes.error.message || '', createRes.error.code)) {
            rateLimitedEmailRef.current = trimmed;
            setResendCooldown(DEFAULT_RETRY_WAIT_SECONDS);
          }
          setErrorMsg(formatClerkAuthError(createRes.error, 'password-reset'));
          return;
        }
        const sendRes = await signIn.resetPasswordEmailCode.sendCode();
        if (sendRes.error) {
          if (isRateLimitError(sendRes.error.message || '', sendRes.error.code)) {
            rateLimitedEmailRef.current = trimmed;
            setResendCooldown(DEFAULT_RETRY_WAIT_SECONDS);
          }
          setErrorMsg(formatClerkAuthError(sendRes.error, 'password-reset'));
          return;
        }
      } else if (preferredContext === 'mfa') {
        const mfaRes = await signIn.mfa.sendEmailCode();
        if (mfaRes.error) {
          if (isRateLimitError(mfaRes.error.message || '', mfaRes.error.code)) {
            rateLimitedEmailRef.current = trimmed;
            setResendCooldown(DEFAULT_RETRY_WAIT_SECONDS);
          }
          setErrorMsg(formatClerkAuthError(mfaRes.error, 'send-otp'));
          return;
        }
      } else if (preferredContext === 'signup') {
        if (!isResend) {
          await signUp.reset().catch(() => {});
          const createUp = await signUp.create({ emailAddress: trimmed });
          if (createUp.error) {
            setErrorMsg(formatClerkAuthError(createUp.error, 'send-otp'));
            return;
          }
        }
        const sendUp = await signUp.verifications.sendEmailCode();
        if (sendUp.error) {
          if (isRateLimitError(sendUp.error.message || '', sendUp.error.code)) {
            rateLimitedEmailRef.current = trimmed;
            setResendCooldown(DEFAULT_RETRY_WAIT_SECONDS);
          }
          setErrorMsg(formatClerkAuthError(sendUp.error, 'send-otp'));
          return;
        }
      } else {
        await signIn.reset().catch(() => {});
        const sendIn = await signIn.emailCode.sendCode({ emailAddress: trimmed });

        const missingAccount =
          signIn.isTransferable ||
          sendIn.error?.code === 'form_identifier_not_found' ||
          sendIn.error?.message?.toLowerCase().includes("couldn't find your account");

        if (missingAccount) {
          await signUp.reset().catch(() => {});
          const createUp = await signUp.create({ emailAddress: trimmed });
          if (createUp.error) {
            if (isRateLimitError(createUp.error.message || '', createUp.error.code)) {
              rateLimitedEmailRef.current = trimmed;
              setResendCooldown(DEFAULT_RETRY_WAIT_SECONDS);
            }
            setErrorMsg(formatClerkAuthError(createUp.error, 'send-otp'));
            return;
          }
          const sendUp = await signUp.verifications.sendEmailCode();
          if (sendUp.error) {
            if (isRateLimitError(sendUp.error.message || '', sendUp.error.code)) {
              rateLimitedEmailRef.current = trimmed;
              setResendCooldown(DEFAULT_RETRY_WAIT_SECONDS);
            }
            setErrorMsg(formatClerkAuthError(sendUp.error, 'send-otp'));
            return;
          }
          resolvedContext = 'signup';
        } else if (sendIn.error) {
          if (isRateLimitError(sendIn.error.message || '', sendIn.error.code)) {
            rateLimitedEmailRef.current = trimmed;
            setResendCooldown(DEFAULT_RETRY_WAIT_SECONDS);
          }
          setErrorMsg(formatClerkAuthError(sendIn.error, 'send-otp'));
          return;
        }
      }

      const deliveryCheck = await checkEmailDeliveryStatus(trimmed, startedAtMs);
      if (deliveryCheck.failedError) {
        setErrorMsg(deliveryCheck.failedError);
        return;
      }

      enterCheckInbox(trimmed, resolvedContext, deliveryCheck.ttlSeconds, isResend);
    } catch {
      setErrorMsg('Unable to connect right now. Please check your connection and try again.');
    } finally {
      submitLockRef.current = false;
      setSendingCode(false);
      setResetSubmitting(false);
    }
  };

  const handleSendEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await requestEmailCode(email, false, 'signin');
  };

  const handleVerifyCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;

    setErrorMsg('');
    setStatusMsg('');

    if (codeExpiredLocally || (codeExpiresAt && Date.now() >= codeExpiresAt)) {
      setCodeExpiredLocally(true);
      setErrorMsg('This verification code has expired. Please resend a new code.');
      return;
    }

    if (failedAttempts >= MAX_VERIFY_ATTEMPTS) {
      setErrorMsg('Too many incorrect attempts. Please resend a new code.');
      return;
    }

    const code = otpCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setErrorMsg('Please enter all 6 digits of your verification code.');
      return;
    }

    submitLockRef.current = true;
    setVerifyingCode(true);

    try {
      if (verifyContext === 'reset-password') {
        const verifyRes = await signIn.resetPasswordEmailCode.verifyCode({ code });
        if (verifyRes.error) {
          const nextAttempts = failedAttempts + 1;
          setFailedAttempts(nextAttempts);
          if (nextAttempts >= MAX_VERIFY_ATTEMPTS) {
            setOtpCode('');
            setErrorMsg('Too many incorrect attempts. Please resend a new code.');
          } else {
            setErrorMsg(formatClerkAuthError(verifyRes.error, 'verify-otp'));
          }
          return;
        }

        if (signIn.status === 'needs_new_password') {
          setOtpCode('');
          setStatusMsg('Code verified. Choose a new password for your account.');
          setStep('update-password');
          return;
        }

        if (signIn.status === 'complete') {
          const fin = await signIn.finalize();
          if (fin.error) {
            setErrorMsg(formatClerkAuthError(fin.error, 'verify-otp'));
            return;
          }
          await syncBackendSession(false);
          setOtpCode('');
          navigateAfterAuth();
          return;
        }

        setErrorMsg('Please continue by setting a new password.');
        setStep('update-password');
        return;
      }

      if (verifyContext === 'signup') {
        const verifyRes = await signUp.verifications.verifyEmailCode({ code });
        if (verifyRes.error) {
          const nextAttempts = failedAttempts + 1;
          setFailedAttempts(nextAttempts);
          if (nextAttempts >= MAX_VERIFY_ATTEMPTS) {
            setOtpCode('');
            setErrorMsg('Too many incorrect attempts. Please resend a new code.');
          } else {
            setErrorMsg(formatClerkAuthError(verifyRes.error, 'verify-otp'));
          }
          return;
        }

        if (signUp.status !== 'complete') {
          setErrorMsg(
            signUp.missingFields.length > 0
              ? 'Please complete the remaining account fields to finish.'
              : "We couldn't complete account verification right now. Please try again.",
          );
          return;
        }

        const fin = await signUp.finalize();
        if (fin.error) {
          setErrorMsg(formatClerkAuthError(fin.error, 'verify-otp'));
          return;
        }

        await syncBackendSession(true);
        setOtpCode('');
        navigateAfterAuth();
        return;
      }

      if (verifyContext === 'mfa') {
        const verifyRes = await signIn.mfa.verifyEmailCode({ code });
        if (verifyRes.error) {
          const nextAttempts = failedAttempts + 1;
          setFailedAttempts(nextAttempts);
          if (nextAttempts >= MAX_VERIFY_ATTEMPTS) {
            setOtpCode('');
            setErrorMsg('Too many incorrect attempts. Please resend a new code.');
          } else {
            setErrorMsg(formatClerkAuthError(verifyRes.error, 'verify-otp'));
          }
          return;
        }

        if (signIn.status !== 'complete') {
          setErrorMsg("We couldn't complete sign-in verification right now. Please try again.");
          return;
        }

        const fin = await signIn.finalize();
        if (fin.error) {
          setErrorMsg(formatClerkAuthError(fin.error, 'verify-otp'));
          return;
        }

        await syncBackendSession(false);
        setOtpCode('');
        navigateAfterAuth();
        return;
      }

      // Default: email-code sign-in
      const verifyRes = await signIn.emailCode.verifyCode({ code });
      if (verifyRes.error) {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        if (nextAttempts >= MAX_VERIFY_ATTEMPTS) {
          setOtpCode('');
          setErrorMsg('Too many incorrect attempts. Please resend a new code.');
        } else {
          setErrorMsg(formatClerkAuthError(verifyRes.error, 'verify-otp'));
        }
        return;
      }

      if (signIn.status === 'needs_second_factor' || signIn.status === 'needs_client_trust') {
        const supportsEmailMfa = signIn.supportedSecondFactors.some(
          (f) => f.strategy === 'email_code',
        );
        if (supportsEmailMfa && emailDeliveryConfigured) {
          const startedAtMs = Date.now();
          const mfaSend = await signIn.mfa.sendEmailCode();
          if (mfaSend.error) {
            setErrorMsg(formatClerkAuthError(mfaSend.error, 'send-otp'));
            return;
          }
          const deliveryCheck = await checkEmailDeliveryStatus(sentEmail, startedAtMs);
          if (deliveryCheck.failedError) {
            setErrorMsg(deliveryCheck.failedError);
            return;
          }
          enterCheckInbox(sentEmail, 'mfa', deliveryCheck.ttlSeconds, false);
          setStatusMsg('Additional device verification required. Enter the new 6-digit code sent to your email.');
          return;
        }
        setErrorMsg('Additional verification is required for this account.');
        return;
      }

      if (signIn.status !== 'complete') {
        setErrorMsg("We couldn't complete sign-in right now. Please try again.");
        return;
      }

      const fin = await signIn.finalize();
      if (fin.error) {
        setErrorMsg(formatClerkAuthError(fin.error, 'verify-otp'));
        return;
      }

      await syncBackendSession(false);
      setOtpCode('');
      navigateAfterAuth();
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : "We couldn't verify that code right now. Please try again.",
      );
    } finally {
      submitLockRef.current = false;
      setVerifyingCode(false);
    }
  };

  const handlePasswordSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;

    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !isValidEmailAddress(trimmed)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }
    if (!clerkConfigured) {
      setErrorMsg('Sign-in is not configured yet. Please check Clerk configuration.');
      return;
    }

    setErrorMsg('');
    setStatusMsg('');
    submitLockRef.current = true;
    setPasswordSubmitting(true);

    try {
      await signIn.reset().catch(() => {});
      const res = await signIn.password({
        emailAddress: trimmed,
        password,
      });

      if (res.error) {
        setErrorMsg(formatClerkAuthError(res.error, 'password-signin'));
        return;
      }

      if (signIn.status === 'needs_client_trust' || signIn.status === 'needs_second_factor') {
        const supportsEmailMfa = signIn.supportedSecondFactors.some(
          (f) => f.strategy === 'email_code',
        );
        if (!supportsEmailMfa) {
          setErrorMsg(
            'This account requires a second verification factor that is not supported here.',
          );
          return;
        }
        if (!emailDeliveryConfigured) {
          setErrorMsg(
            'Additional email verification is required, but email delivery is not configured on the server yet.',
          );
          return;
        }
        const startedAtMs = Date.now();
        const mfaRes = await signIn.mfa.sendEmailCode();
        if (mfaRes.error) {
          setErrorMsg(formatClerkAuthError(mfaRes.error, 'send-otp'));
          return;
        }
        const deliveryCheck = await checkEmailDeliveryStatus(trimmed, startedAtMs);
        if (deliveryCheck.failedError) {
          setErrorMsg(deliveryCheck.failedError);
          return;
        }
        setPassword('');
        enterCheckInbox(trimmed, 'mfa', deliveryCheck.ttlSeconds, false);
        return;
      }

      if (signIn.status === 'needs_new_password') {
        setPassword('');
        setStep('update-password');
        return;
      }

      if (signIn.status !== 'complete') {
        setErrorMsg("We couldn't complete sign-in right now. Please try again.");
        return;
      }

      const fin = await signIn.finalize();
      if (fin.error) {
        setErrorMsg(formatClerkAuthError(fin.error, 'password-signin'));
        return;
      }

      await syncBackendSession(false);
      setPassword('');
      navigateAfterAuth();
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to connect right now. Please check your connection and try again.',
      );
    } finally {
      submitLockRef.current = false;
      setPasswordSubmitting(false);
    }
  };

  const handlePasswordSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;

    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !isValidEmailAddress(trimmed)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setErrorMsg(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }
    if (!clerkConfigured) {
      setErrorMsg('Account creation is not configured yet. Please check Clerk configuration.');
      return;
    }
    if (!emailDeliveryConfigured) {
      setErrorMsg(
        'Email verification delivery is not configured yet. Configure Resend and Clerk webhook signing to create new verified accounts.',
      );
      return;
    }

    setErrorMsg('');
    setStatusMsg('');
    submitLockRef.current = true;
    setPasswordSubmitting(true);

    try {
      await signUp.reset().catch(() => {});
      const res = await signUp.password({
        emailAddress: trimmed,
        password,
      });

      if (res.error) {
        if (isRateLimitError(res.error.message || '', res.error.code)) {
          rateLimitedEmailRef.current = trimmed;
          setResendCooldown(DEFAULT_RETRY_WAIT_SECONDS);
        }
        setErrorMsg(formatClerkAuthError(res.error, 'password-signup'));
        return;
      }

      setPassword('');

      if (signUp.status === 'complete') {
        const fin = await signUp.finalize();
        if (fin.error) {
          setErrorMsg(formatClerkAuthError(fin.error, 'password-signup'));
          return;
        }
        await syncBackendSession(true);
        navigateAfterAuth();
        return;
      }

      if (
        signUp.unverifiedFields.includes('email_address') ||
        signUp.status === 'missing_requirements'
      ) {
        const startedAtMs = Date.now();
        const sendRes = await signUp.verifications.sendEmailCode();
        if (sendRes.error) {
          setErrorMsg(formatClerkAuthError(sendRes.error, 'send-otp'));
          return;
        }
        const deliveryCheck = await checkEmailDeliveryStatus(trimmed, startedAtMs);
        if (deliveryCheck.failedError) {
          setErrorMsg(deliveryCheck.failedError);
          return;
        }
        enterCheckInbox(trimmed, 'signup', deliveryCheck.ttlSeconds, false);
        return;
      }

      setErrorMsg("We couldn't complete account creation right now. Please try again.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to connect right now. Please check your connection and try again.',
      );
    } finally {
      submitLockRef.current = false;
      setPasswordSubmitting(false);
    }
  };

  const handlePasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await requestEmailCode(email, false, 'reset-password');
  };

  const handleUpdatePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setErrorMsg(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please re-enter them.');
      return;
    }

    if (signIn.status !== 'needs_new_password') {
      setErrorMsg('Verify your email reset code first before setting a new password.');
      return;
    }

    setErrorMsg('');
    setStatusMsg('');
    submitLockRef.current = true;
    setPasswordSubmitting(true);

    try {
      const res = await signIn.resetPasswordEmailCode.submitPassword({
        password: newPassword,
        signOutOfOtherSessions: true,
      });

      if (res.error) {
        setErrorMsg(formatClerkAuthError(res.error, 'update-password'));
        return;
      }

      setNewPassword('');
      setConfirmPassword('');

      const updatedStatus = signIn.status as string;
      if (updatedStatus === 'complete') {
        const fin = await signIn.finalize();
        if (fin.error) {
          setErrorMsg(formatClerkAuthError(fin.error, 'update-password'));
          return;
        }
        await syncBackendSession(false);
        onPasswordRecoveryComplete?.();
        navigateAfterAuth();
        return;
      }

      onPasswordRecoveryComplete?.();
      switchStep('password-signin');
      setStatusMsg('Your password has been updated. Sign in with your new password.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : "We couldn't update your password right now. Please try again.",
      );
    } finally {
      submitLockRef.current = false;
      setPasswordSubmitting(false);
    }
  };

  const handleUseDifferentEmail = () => {
    void signIn.reset().catch(() => {});
    void signUp.reset().catch(() => {});
    const returnStep: AuthStep =
      verifyContext === 'reset-password'
        ? 'password-reset'
        : verifyContext === 'mfa'
          ? 'password-signin'
          : 'email-signin';
    setStep(returnStep);
    setOtpCode('');
    setErrorMsg('');
    setStatusMsg('');
    setFailedAttempts(0);
    setCodeExpiredLocally(false);
    setCodeTtlSeconds(null);
    setCodeExpiresAt(null);
    window.requestAnimationFrame(() => emailInputRef.current?.focus());
  };

  const normalizedTypedEmail = email.trim().toLowerCase();
  const isSendCooldownActive =
    resendCooldown > 0 && rateLimitedEmailRef.current === normalizedTypedEmail;

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-white px-5 py-12 text-[#0A0A0A]">
      <div className="w-full max-w-[388px]">
        {/* Medium Ebook AI Logo centered above heading */}
        <div className="flex justify-center">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
            aria-label="Ebook AI home"
            className="inline-flex focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0A0A0A]"
          >
            <BrandLogo size="md" forceLight />
          </a>
        </div>

        {/* SCREEN 1 — EMAIL SIGN-IN */}
        {step === 'email-signin' && (
          <>
            <h1 className="font-display mt-8 text-center text-[26px] font-bold leading-[1.2] tracking-[-0.025em] text-[#0A0A0A] sm:text-[28px]">
              Sign in to Ebook AI
            </h1>
            <p className="mt-2.5 text-center text-[14.5px] leading-[1.55] text-[#52525B]">
              Enter your email and we&apos;ll send you a verification code. New here? The same
              process creates your account.
            </p>

            <form onSubmit={handleSendEmailSubmit} noValidate className="mt-8 space-y-4">
              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-left text-[13px] font-medium text-[#0A0A0A]"
                >
                  Email
                </label>
                <input
                  ref={emailInputRef}
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Enter your email address."
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-[14.5px] text-[#0A0A0A] placeholder:text-[#A1A1AA] transition-colors focus:border-[#0A0A0A] focus:outline-none"
                />
              </div>

              {errorMsg && (
                <p role="alert" className="text-left text-[13px] font-medium text-[#991B1B]">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={sendingCode || isSendCooldownActive}
                className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0A0A0A] px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {sendingCode && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>
                  {sendingCode
                    ? 'Sending verification code...'
                    : isSendCooldownActive
                      ? `Try again in ${resendCooldown}s`
                      : 'Send me a code'}
                </span>
              </button>
            </form>

            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={() => switchStep('password-signin')}
                className="cursor-pointer text-[13.5px] font-medium text-[#52525B] underline-offset-4 transition-colors hover:text-[#0A0A0A] hover:underline"
              >
                Use a password instead
              </button>
            </div>
          </>
        )}

        {/* SCREEN 2 — PASSWORD SIGN-IN */}
        {step === 'password-signin' && (
          <>
            <h1 className="font-display mt-8 text-center text-[26px] font-bold leading-[1.2] tracking-[-0.025em] text-[#0A0A0A] sm:text-[28px]">
              Sign in with a password
            </h1>

            <form onSubmit={handlePasswordSignInSubmit} noValidate className="mt-8 space-y-4">
              <div>
                <label
                  htmlFor="auth-password-email"
                  className="block text-left text-[13px] font-medium text-[#0A0A0A]"
                >
                  Email
                </label>
                <input
                  ref={emailInputRef}
                  id="auth-password-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Enter your email address."
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-[14.5px] text-[#0A0A0A] placeholder:text-[#A1A1AA] transition-colors focus:border-[#0A0A0A] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-left text-[13px] font-medium text-[#0A0A0A]"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    ref={passwordInputRef}
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder="Enter your password"
                    className="h-11 w-full rounded-lg border border-[#D4D4D8] bg-white pl-3.5 pr-11 text-[14.5px] text-[#0A0A0A] placeholder:text-[#A1A1AA] transition-colors focus:border-[#0A0A0A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center text-[#71717A] transition-colors hover:text-[#0A0A0A]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <p role="alert" className="text-left text-[13px] font-medium text-[#991B1B]">
                  {errorMsg}
                </p>
              )}

              {statusMsg && (
                <p
                  role="status"
                  className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-4 py-2.5 text-center text-[13px] text-[#0A0A0A]"
                >
                  {statusMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={passwordSubmitting}
                className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0A0A0A] px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {passwordSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>{passwordSubmitting ? 'Signing in...' : 'Sign in'}</span>
              </button>
            </form>

            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => switchStep('password-reset')}
                className="cursor-pointer text-[13.5px] font-medium text-[#52525B] underline-offset-4 transition-colors hover:text-[#0A0A0A] hover:underline"
              >
                Forgot it? Reset your password
              </button>
            </div>

            <div className="my-6 border-t border-[#E4E4E7]" aria-hidden="true" />

            <div className="space-y-4 text-center">
              <button
                type="button"
                onClick={() => switchStep('email-signin')}
                className="inline-flex cursor-pointer items-center gap-1.5 text-[13.5px] font-medium text-[#0A0A0A] underline-offset-4 transition-colors hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign in with email instead</span>
              </button>

              <p className="text-[13.5px] text-[#52525B]">
                New here?{' '}
                <button
                  type="button"
                  onClick={() => switchStep('password-signup')}
                  className="cursor-pointer font-semibold text-[#0A0A0A] underline-offset-4 hover:underline"
                >
                  Create an account with a password
                </button>
              </p>
            </div>
          </>
        )}

        {/* SCREEN 3 — CHECK YOUR INBOX */}
        {step === 'check-inbox' && (
          <>
            <h1 className="font-display mt-8 text-center text-[26px] font-bold leading-[1.2] tracking-[-0.025em] text-[#0A0A0A] sm:text-[28px]">
              Check your inbox
            </h1>
            <p className="mt-2.5 text-center text-[14.5px] leading-[1.55] text-[#52525B]">
              {verifyContext === 'reset-password' ? (
                <>
                  We sent a 6-digit password reset code to{' '}
                  <span className="font-medium text-[#0A0A0A]">{sentEmail}</span>. Enter the code
                  below to choose a new password.
                </>
              ) : (
                <>
                  We sent a 6-digit verification code to{' '}
                  <span className="font-medium text-[#0A0A0A]">{sentEmail}</span>. Enter the code
                  below to continue.
                </>
              )}
            </p>

            <form onSubmit={handleVerifyCodeSubmit} noValidate className="mt-8 space-y-4">
              <div>
                <label
                  htmlFor="auth-otp-code"
                  className="block text-left text-[13px] font-medium text-[#0A0A0A]"
                >
                  6-digit code
                </label>
                <input
                  ref={codeInputRef}
                  id="auth-otp-code"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="one-time-code"
                  maxLength={OTP_LENGTH}
                  value={otpCode}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH);
                    setOtpCode(digits);
                    if (errorMsg) setErrorMsg('');
                  }}
                  onPaste={(e) => {
                    const pasted = e.clipboardData
                      .getData('text')
                      .replace(/\D/g, '')
                      .slice(0, OTP_LENGTH);
                    if (!pasted) return;
                    e.preventDefault();
                    setOtpCode(pasted);
                    if (errorMsg) setErrorMsg('');
                  }}
                  disabled={verifyingCode || sendingCode || resetSubmitting}
                  placeholder="Enter 6-digit code"
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-center font-mono text-[18px] font-semibold tracking-[0.25em] text-[#0A0A0A] tabular-nums placeholder:font-sans placeholder:text-[14.5px] placeholder:font-normal placeholder:tracking-normal placeholder:text-[#A1A1AA] transition-colors focus:border-[#0A0A0A] focus:outline-none disabled:bg-[#FAFAFA] disabled:opacity-60"
                />
                <p className="mt-2 text-left text-[12.5px] text-[#71717A]">
                  {codeExpiredLocally
                    ? 'This verification code has expired. Resend a new code below.'
                    : formatCodeExpiryText(codeTtlSeconds)}
                </p>
              </div>

              {errorMsg && (
                <p role="alert" className="text-left text-[13px] font-medium text-[#991B1B]">
                  {errorMsg}
                </p>
              )}

              {statusMsg && (
                <p
                  role="status"
                  className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-4 py-2.5 text-center text-[13px] text-[#0A0A0A]"
                >
                  {statusMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={
                  verifyingCode ||
                  sendingCode ||
                  resetSubmitting ||
                  otpCode.length !== OTP_LENGTH ||
                  codeExpiredLocally ||
                  failedAttempts >= MAX_VERIFY_ATTEMPTS
                }
                className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0A0A0A] px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-55"
              >
                {verifyingCode && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>
                  {verifyingCode
                    ? 'Verifying code...'
                    : verifyContext === 'reset-password'
                      ? 'Continue'
                      : 'Sign in with code'}
                </span>
              </button>
            </form>

            <div className="my-6 border-t border-[#E4E4E7]" aria-hidden="true" />

            <div className="space-y-3.5 text-center">
              <p className="text-[13px] text-[#52525B]">
                No email after a minute? Check your spam folder, then resend.
              </p>

              <button
                type="button"
                disabled={sendingCode || resetSubmitting || verifyingCode || resendCooldown > 0}
                onClick={() => void requestEmailCode(sentEmail, true, verifyContext)}
                className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#D4D4D8] bg-white px-4 text-[14px] font-medium text-[#0A0A0A] transition-colors hover:bg-[#FAFAFA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {sendingCode || resetSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Mail className="h-4 w-4 text-[#52525B]" aria-hidden="true" />
                )}
                <span>
                  {sendingCode || resetSubmitting
                    ? 'Resending code...'
                    : resendCooldown > 0
                      ? `Resend code (${resendCooldown}s)`
                      : 'Resend code'}
                </span>
              </button>

              <div>
                <button
                  type="button"
                  disabled={sendingCode || resetSubmitting || verifyingCode}
                  onClick={handleUseDifferentEmail}
                  className="cursor-pointer text-[13.5px] font-medium text-[#52525B] underline-offset-4 transition-colors hover:text-[#0A0A0A] hover:underline disabled:opacity-50"
                >
                  Use a different email
                </button>
              </div>
            </div>
          </>
        )}

        {/* PASSWORD REGISTRATION SCREEN */}
        {step === 'password-signup' && (
          <>
            <h1 className="font-display mt-8 text-center text-[26px] font-bold leading-[1.2] tracking-[-0.025em] text-[#0A0A0A] sm:text-[28px]">
              Create an account
            </h1>
            <p className="mt-2.5 text-center text-[14.5px] leading-[1.55] text-[#52525B]">
              Enter your email and choose a password to create your Ebook AI account.
            </p>

            <form onSubmit={handlePasswordSignUpSubmit} noValidate className="mt-8 space-y-4">
              <div>
                <label
                  htmlFor="auth-signup-email"
                  className="block text-left text-[13px] font-medium text-[#0A0A0A]"
                >
                  Email
                </label>
                <input
                  ref={emailInputRef}
                  id="auth-signup-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Enter your email address."
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-[14.5px] text-[#0A0A0A] placeholder:text-[#A1A1AA] transition-colors focus:border-[#0A0A0A] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-signup-password"
                  className="block text-left text-[13px] font-medium text-[#0A0A0A]"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="auth-signup-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                    className="h-11 w-full rounded-lg border border-[#D4D4D8] bg-white pl-3.5 pr-11 text-[14.5px] text-[#0A0A0A] placeholder:text-[#A1A1AA] transition-colors focus:border-[#0A0A0A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center text-[#71717A] transition-colors hover:text-[#0A0A0A]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <p role="alert" className="text-left text-[13px] font-medium text-[#991B1B]">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={passwordSubmitting}
                className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0A0A0A] px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {passwordSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>{passwordSubmitting ? 'Creating account...' : 'Create account'}</span>
              </button>
            </form>

            <div className="my-6 border-t border-[#E4E4E7]" aria-hidden="true" />

            <div className="space-y-3 text-center">
              <div>
                <button
                  type="button"
                  onClick={() => switchStep('password-signin')}
                  className="cursor-pointer text-[13.5px] font-medium text-[#52525B] underline-offset-4 hover:text-[#0A0A0A] hover:underline"
                >
                  Already have a password? Sign in
                </button>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => switchStep('email-signin')}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-[13.5px] font-medium text-[#0A0A0A] underline-offset-4 hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign in with email instead</span>
                </button>
              </div>
            </div>
          </>
        )}

        {/* PASSWORD RECOVERY — REQUEST RESET CODE */}
        {step === 'password-reset' && (
          <>
            <h1 className="font-display mt-8 text-center text-[26px] font-bold leading-[1.2] tracking-[-0.025em] text-[#0A0A0A] sm:text-[28px]">
              Reset your password
            </h1>
            <p className="mt-2.5 text-center text-[14.5px] leading-[1.55] text-[#52525B]">
              Enter your email address and we&apos;ll send you a 6-digit code to reset your
              password.
            </p>

            <form onSubmit={handlePasswordResetSubmit} noValidate className="mt-8 space-y-4">
              <div>
                <label
                  htmlFor="auth-reset-email"
                  className="block text-left text-[13px] font-medium text-[#0A0A0A]"
                >
                  Email
                </label>
                <input
                  ref={emailInputRef}
                  id="auth-reset-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Enter your email address."
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-[14.5px] text-[#0A0A0A] placeholder:text-[#A1A1AA] transition-colors focus:border-[#0A0A0A] focus:outline-none"
                />
              </div>

              {errorMsg && (
                <p role="alert" className="text-left text-[13px] font-medium text-[#991B1B]">
                  {errorMsg}
                </p>
              )}

              {statusMsg && (
                <p
                  role="status"
                  className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-4 py-3 text-center text-[13px] leading-[1.55] text-[#0A0A0A]"
                >
                  {statusMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={resetSubmitting || isSendCooldownActive}
                className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0A0A0A] px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {resetSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>
                  {resetSubmitting
                    ? 'Sending reset code...'
                    : isSendCooldownActive
                      ? `Try again in ${resendCooldown}s`
                      : 'Send reset code'}
                </span>
              </button>
            </form>

            <div className="my-6 border-t border-[#E4E4E7]" aria-hidden="true" />

            <div className="space-y-3 text-center">
              <div>
                <button
                  type="button"
                  onClick={() => switchStep('password-signin')}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-[13.5px] font-medium text-[#0A0A0A] underline-offset-4 hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to password sign in</span>
                </button>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => switchStep('email-signin')}
                  className="cursor-pointer text-[13.5px] font-medium text-[#52525B] underline-offset-4 hover:text-[#0A0A0A] hover:underline"
                >
                  Sign in with email instead
                </button>
              </div>
            </div>
          </>
        )}

        {/* PASSWORD RECOVERY — SET NEW PASSWORD */}
        {step === 'update-password' && (
          <>
            <h1 className="font-display mt-8 text-center text-[26px] font-bold leading-[1.2] tracking-[-0.025em] text-[#0A0A0A] sm:text-[28px]">
              Set a new password
            </h1>
            <p className="mt-2.5 text-center text-[14.5px] leading-[1.55] text-[#52525B]">
              Choose a new password for your Ebook AI account.
            </p>

            {signIn.status !== 'needs_new_password' ? (
              <div className="mt-8 space-y-4">
                <p className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-4 py-3 text-center text-[13px] leading-[1.55] text-[#52525B]">
                  Enter your email to verify a password reset code first.
                </p>
                <button
                  type="button"
                  onClick={() => switchStep('password-reset')}
                  className="flex h-11 w-full cursor-pointer items-center justify-center rounded-lg bg-[#0A0A0A] px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-[#262626]"
                >
                  Request reset code
                </button>
              </div>
            ) : (
              <form onSubmit={handleUpdatePasswordSubmit} noValidate className="mt-8 space-y-4">
                <div>
                  <label
                    htmlFor="auth-new-password"
                    className="block text-left text-[13px] font-medium text-[#0A0A0A]"
                  >
                    New password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="auth-new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (errorMsg) setErrorMsg('');
                      }}
                      placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                      className="h-11 w-full rounded-lg border border-[#D4D4D8] bg-white pl-3.5 pr-11 text-[14.5px] text-[#0A0A0A] placeholder:text-[#A1A1AA] transition-colors focus:border-[#0A0A0A] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center text-[#71717A] transition-colors hover:text-[#0A0A0A]"
                    >
                      {showNewPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-left text-[13px] font-medium text-[#0A0A0A]"
                  >
                    Confirm new password
                  </label>
                  <input
                    id="auth-confirm-password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder="Re-enter your new password"
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#D4D4D8] bg-white px-3.5 text-[14.5px] text-[#0A0A0A] placeholder:text-[#A1A1AA] transition-colors focus:border-[#0A0A0A] focus:outline-none"
                  />
                </div>

                {errorMsg && (
                  <p role="alert" className="text-left text-[13px] font-medium text-[#991B1B]">
                    {errorMsg}
                  </p>
                )}

                {statusMsg && (
                  <p
                    role="status"
                    className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-4 py-2.5 text-center text-[13px] text-[#0A0A0A]"
                  >
                    {statusMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={passwordSubmitting}
                  className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0A0A0A] px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {passwordSubmitting && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>{passwordSubmitting ? 'Updating password...' : 'Update password'}</span>
                </button>
              </form>
            )}

            <div className="my-6 border-t border-[#E4E4E7]" aria-hidden="true" />

            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  onPasswordRecoveryComplete?.();
                  switchStep('email-signin');
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 text-[13.5px] font-medium text-[#52525B] underline-offset-4 hover:text-[#0A0A0A] hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign in with email instead</span>
              </button>
            </div>
          </>
        )}

        {configLoaded && !clerkConfigured && (
          <div className="mt-6 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-4 py-3 text-center text-[12.5px] leading-[1.55] text-[#52525B]">
            Clerk authentication is not connected yet. Configure Clerk environment variables to sign in.
          </div>
        )}

        {configLoaded && clerkConfigured && !emailDeliveryConfigured && (
          <div className="mt-6 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-4 py-3 text-center text-[12.5px] leading-[1.55] text-[#52525B]">
            Email code delivery is waiting on Resend &amp; Clerk webhook configuration.
          </div>
        )}

        <p className="mt-8 text-center text-[12.5px] leading-[1.6] text-[#71717A]">
          By continuing you agree to the{' '}
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/terms');
            }}
            className="font-medium text-[#52525B] underline underline-offset-4 hover:text-[#0A0A0A]"
          >
            Terms
          </a>{' '}
          and{' '}
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/privacy');
            }}
            className="font-medium text-[#52525B] underline underline-offset-4 hover:text-[#0A0A0A]"
          >
            Privacy Policy
          </a>
          .
        </p>
      </div>
    </div>
  );
}

export function SignupPlaceholder(props: AuthPlaceholderProps) {
  if (!props.clerkPublishableKey) {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center bg-white px-5 py-12 text-[#0A0A0A]">
        <div className="w-full max-w-[388px]">
          <div className="flex justify-center">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                props.onNavigate('/');
              }}
              aria-label="Ebook AI home"
              className="inline-flex focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0A0A0A]"
            >
              <BrandLogo size="md" forceLight />
            </a>
          </div>
          <h1 className="font-display mt-8 text-center text-[26px] font-bold leading-[1.2] tracking-[-0.025em] text-[#0A0A0A] sm:text-[28px]">
            Sign in to Ebook AI
          </h1>
          <p className="mt-2.5 text-center text-[14.5px] leading-[1.55] text-[#52525B]">
            Enter your email and we&apos;ll send you a verification code. New here? The same
            process creates your account.
          </p>
          <div className="mt-6 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-4 py-3 text-center text-[12.5px] leading-[1.55] text-[#52525B]">
            {props.configLoaded
              ? 'Clerk authentication is not connected yet. Set CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY in environment variables.'
              : 'Loading authentication configuration...'}
          </div>
          <p className="mt-8 text-center text-[12.5px] leading-[1.6] text-[#71717A]">
            By continuing you agree to the{' '}
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                props.onNavigate('/terms');
              }}
              className="font-medium text-[#52525B] underline underline-offset-4 hover:text-[#0A0A0A]"
            >
              Terms
            </a>{' '}
            and{' '}
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                props.onNavigate('/privacy');
              }}
              className="font-medium text-[#52525B] underline underline-offset-4 hover:text-[#0A0A0A]"
            >
              Privacy Policy
            </a>
            .
          </p>
        </div>
      </div>
    );
  }

  return <ClerkAuthFlow {...props} />;
}
