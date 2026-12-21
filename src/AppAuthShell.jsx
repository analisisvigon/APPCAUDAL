import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import PlayerApp from './PlayerApp';
import { resolveAppIdentity } from './auth/resolveAppIdentity';
import { loadAuthorizedSportsContexts, loadOperationalPreferredContextId,
  verifySelectableSportsContext } from './sports/authorizedContext';
import { findPreferredActiveContext } from './sports/primaryContext';
import TeamSelector from './sports/TeamSelector';
import { supabase } from './lib/supabase';

const StaffApp = lazy(() => import('./App'));
const AbpVideoAccessPage = lazy(() => import('./components/library/AbpVideoReferences').then(module => ({ default: module.AbpVideoAccessPage })));
const ENABLE_CTS_FRONTEND = import.meta.env.VITE_MULTICLUB_03_CTS_ENABLED === 'true';
const PREFERRED_ACTIVE_CTS_ID = import.meta.env.VITE_MULTICLUB_PRIMARY_CTS_ID || '';

const INITIAL_AUTH_STATE = {
  status: 'loading_session',
  session: null,
  identity: null,
};

const RESOLVED_STATUSES = new Set(['staff', 'player', 'denied', 'multiple_memberships']);

const logTechnicalAuthError = (context, error) => {
  if (import.meta.env.DEV) console.error(`[APP_AUTH:${context}]`, error);
};

function LoadingScreen({ message }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#02070f] px-6 text-center text-slate-100">
      <div>
        <img src="/branding/nexo-symbol-dark.png" alt="NEXO CLUB" className="mx-auto h-28 w-28 object-contain" />
        <p className="mt-5 text-sm font-black uppercase tracking-[0.18em] text-caudal-electric">{message}</p>
      </div>
    </div>
  );
}

function LoginScreen({ form, submitting, error, onChange, onSubmit }) {
  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_50%_0%,rgba(61,217,255,0.10),transparent_34%),linear-gradient(180deg,#02070f_0%,#071225_48%,#030812_100%)] text-slate-100">
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-4 py-7 text-center sm:px-6 sm:py-10">
        <section className="w-full rounded-[1.65rem] border border-white/10 bg-[#081326]/88 p-6 shadow-[0_24px_80px_rgba(0,0,0,0.38)] backdrop-blur-md sm:p-8">
          <img src="/branding/nexo-lockup-dark.png" alt="Logotipo de NEXO CLUB" className="mx-auto h-auto w-64 max-w-full object-contain" />
          <p className="mt-5 text-[11px] font-black uppercase tracking-[0.26em] text-caudal-electric/90">Acceso privado</p>
          <h1 className="sr-only">NEXO CLUB</h1>
          <p className="mt-2 text-sm font-medium text-slate-500">Tu espacio de análisis, planificación y gestión de fútbol</p>
          {error ? (
            <p role="alert" className="mx-auto mt-5 max-w-sm rounded-2xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">
              {error}
            </p>
          ) : null}
          <form onSubmit={onSubmit} className="mobile-form-controls mx-auto mt-7 grid max-w-sm gap-4 text-left sm:mt-8">
            <label className="space-y-2 text-sm font-semibold text-slate-300">
              <span className="text-xs uppercase tracking-[0.16em] text-slate-500">Email</span>
              <input
                required
                type="email"
                name="email"
                value={form.email}
                onChange={onChange}
                autoComplete="email"
                className="min-h-[52px] w-full rounded-2xl border border-white/15 bg-white/[0.075] px-4 py-3 text-sm font-medium text-white shadow-inner transition duration-200 placeholder:text-slate-400 hover:border-white/25 focus:border-caudal-electric focus:bg-white/[0.095] focus:shadow-[0_0_0_4px_rgba(61,217,255,0.10)]"
                placeholder="tu@email.com"
              />
            </label>
            <label className="space-y-2 text-sm font-semibold text-slate-300">
              <span className="text-xs uppercase tracking-[0.16em] text-slate-500">Contraseña</span>
              <input
                required
                type="password"
                name="password"
                value={form.password}
                onChange={onChange}
                autoComplete="current-password"
                className="min-h-[52px] w-full rounded-2xl border border-white/15 bg-white/[0.075] px-4 py-3 text-sm font-medium text-white shadow-inner transition duration-200 placeholder:text-slate-400 hover:border-white/25 focus:border-caudal-electric focus:bg-white/[0.095] focus:shadow-[0_0_0_4px_rgba(61,217,255,0.10)]"
                placeholder="Tu contraseña"
              />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex min-h-[52px] items-center justify-center rounded-2xl bg-gradient-to-r from-white to-slate-200 px-6 py-3 text-sm font-black text-slate-950 transition duration-200 hover:-translate-y-0.5 hover:from-caudal-electric hover:to-[#aeefff] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {submitting ? 'Comprobando…' : 'Iniciar sesión'}
            </button>
          </form>
          <p className="mx-auto mt-5 max-w-sm text-sm leading-6 text-slate-500">
            Acceso exclusivo para usuarios autorizados de NEXO CLUB
          </p>
        </section>
      </main>
    </div>
  );
}

function AccessMessage({ title, message, onRetry, retryLabel = 'Reintentar', onSignOut, signingOut }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#02070f] px-4 py-8 text-slate-100">
      <main className="w-full max-w-lg rounded-[1.65rem] border border-white/10 bg-[#081326]/90 p-7 text-center shadow-[0_24px_80px_rgba(0,0,0,0.38)] sm:p-9">
        <img src="/branding/nexo-symbol-dark.png" alt="NEXO CLUB" className="mx-auto h-24 w-24 object-contain" />
        <h1 className="mt-6 text-2xl font-black text-white">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-slate-400">{message}</p>
        <div className="mt-7 grid gap-3 sm:grid-cols-2">
          {onRetry ? (
            <button type="button" onClick={onRetry} className="min-h-12 rounded-2xl bg-white/10 px-4 py-3 text-sm font-bold text-white hover:bg-white/15">
              {retryLabel}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onSignOut}
            disabled={signingOut}
            className={`${onRetry ? '' : 'sm:col-span-2'} min-h-12 rounded-2xl bg-caudal-electric px-4 py-3 text-sm font-black text-slate-950 hover:bg-[#7aacff] disabled:opacity-60`}
          >
            {signingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}
          </button>
        </div>
      </main>
    </div>
  );
}

function AppAuthShell() {
  const [authState, setAuthState] = useState(INITIAL_AUTH_STATE);
  const [authForm, setAuthForm] = useState({ email: '', password: '' });
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [selectedSportsContext, setSelectedSportsContext] = useState(null);
  const [selectorContexts, setSelectorContexts] = useState(null);
  const [operationalPreferredId, setOperationalPreferredId] = useState('');
  const [selectorBusy, setSelectorBusy] = useState(false);
  const [selectorError, setSelectorError] = useState('');
  const [showSelector, setShowSelector] = useState(false);
  const mountedRef = useRef(false);
  const stateRef = useRef(INITIAL_AUTH_STATE);
  const resolutionGenerationRef = useRef(0);
  const resolvingUserIdRef = useRef('');
  const sessionRequestRef = useRef(0);
  const contextRequestRef = useRef(0);
  const autoAttemptedRef = useRef('');

  const commitAuthState = useCallback((nextState) => {
    if (!mountedRef.current) return;
    stateRef.current = nextState;
    setAuthState(nextState);
  }, []);

  const resolveSessionIdentity = useCallback((nextSession) => {
    const userId = String(nextSession?.user?.id || '');
    if (!userId) return;
    const generation = ++resolutionGenerationRef.current;
    resolvingUserIdRef.current = userId;
    commitAuthState({ status: 'resolving_identity', session: nextSession, identity: null });
    contextRequestRef.current += 1;
    autoAttemptedRef.current = '';
    setShowSelector(false);
    setSelectedSportsContext(null);
    setSelectorContexts(null);
    setOperationalPreferredId('');

    void resolveAppIdentity(supabase, nextSession)
      .then((identity) => {
        if (
          !mountedRef.current
          || generation !== resolutionGenerationRef.current
          || resolvingUserIdRef.current !== userId
        ) return;
        const latestSession = String(stateRef.current.session?.user?.id || '') === userId
          ? stateRef.current.session
          : nextSession;
        commitAuthState({ status: identity.kind, session: latestSession, identity });
      })
      .catch((error) => {
        if (
          !mountedRef.current
          || generation !== resolutionGenerationRef.current
          || resolvingUserIdRef.current !== userId
        ) return;
        logTechnicalAuthError('IDENTITY_RESOLUTION', error);
        const latestSession = String(stateRef.current.session?.user?.id || '') === userId
          ? stateRef.current.session
          : nextSession;
        commitAuthState({ status: 'identity_error', session: latestSession, identity: null });
      });
  }, [commitAuthState]);

  const applySessionSnapshot = useCallback((nextSession, event = 'SESSION_CHECK') => {
    const nextUserId = String(nextSession?.user?.id || '');
    if (!nextUserId) {
      resolutionGenerationRef.current += 1;
      resolvingUserIdRef.current = '';
      commitAuthState({ status: 'unauthenticated', session: null, identity: null });
      contextRequestRef.current += 1;
      autoAttemptedRef.current = '';
      setShowSelector(false);
      setSelectedSportsContext(null);
      setSelectorContexts(null);
      setOperationalPreferredId('');
      return;
    }

    const currentState = stateRef.current;
    const currentUserId = String(currentState.session?.user?.id || '');
    const sameUser = currentUserId === nextUserId;

    if (sameUser && currentState.status === 'resolving_identity') {
      commitAuthState({ ...currentState, session: nextSession });
      return;
    }
    if (
      sameUser
      && RESOLVED_STATUSES.has(currentState.status)
      && ['INITIAL_SESSION', 'SIGNED_IN', 'TOKEN_REFRESHED', 'SESSION_CHECK'].includes(event)
    ) {
      commitAuthState({ ...currentState, session: nextSession });
      return;
    }

    resolveSessionIdentity(nextSession);
  }, [commitAuthState, resolveSessionIdentity]);

  const checkCurrentSession = useCallback(async () => {
    const requestId = ++sessionRequestRef.current;
    commitAuthState({ status: 'loading_session', session: null, identity: null });
    const { data, error } = await supabase.auth.getSession();
    if (!mountedRef.current || requestId !== sessionRequestRef.current) return;
    if (error) {
      logTechnicalAuthError('GET_SESSION', error);
      commitAuthState({ status: 'identity_error', session: null, identity: null });
      return;
    }
    applySessionSnapshot(data.session ?? null, 'SESSION_CHECK');
  }, [applySessionSnapshot, commitAuthState]);

  useEffect(() => {
    mountedRef.current = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      sessionRequestRef.current += 1;
      window.setTimeout(() => {
        if (mountedRef.current) applySessionSnapshot(nextSession, event);
      }, 0);
    });
    void checkCurrentSession();

    return () => {
      mountedRef.current = false;
      resolutionGenerationRef.current += 1;
      sessionRequestRef.current += 1;
      subscription.unsubscribe();
    };
  }, [applySessionSnapshot, checkCurrentSession]);

  const handleAuthFormChange = (event) => {
    const { name, value } = event.target;
    setAuthForm((current) => ({ ...current, [name]: value }));
  };

  const handleAuthSubmit = async (event) => {
    event.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: authForm.email.trim(),
      password: authForm.password,
    });
    if (error) {
      logTechnicalAuthError('SIGN_IN', error);
      setAuthError('No se pudo iniciar sesión. Revisa tus credenciales y vuelve a intentarlo.');
      setAuthSubmitting(false);
      return;
    }
    setAuthForm((current) => ({ ...current, password: '' }));
    setAuthSubmitting(false);
    if (data.session) applySessionSnapshot(data.session, 'SIGNED_IN');
  };

  const handleSignOut = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    setAuthError('');
    resolutionGenerationRef.current += 1;
    resolvingUserIdRef.current = '';
    contextRequestRef.current += 1;
    const previousSession = stateRef.current.session;
    commitAuthState({ status: 'loading_session', session: null, identity: null });
    const { error } = await supabase.auth.signOut();
    if (error) {
      logTechnicalAuthError('SIGN_OUT', error);
      commitAuthState({ status: 'identity_error', session: previousSession, identity: null });
      setSigningOut(false);
      return;
    }
    applySessionSnapshot(null, 'SIGNED_OUT');
    setSigningOut(false);
  }, [applySessionSnapshot, commitAuthState, signingOut]);

  const retryIdentity = () => {
    const currentSession = stateRef.current.session;
    if (currentSession?.user?.id) resolveSessionIdentity(currentSession);
    else void checkCurrentSession();
  };

  useEffect(() => {
    const identity = authState.identity;
    const isOwner = (authState.status === 'staff' && identity?.membership?.role === 'owner')
      || (authState.status === 'multiple_memberships'
        && identity?.memberships?.some((row) => row.role === 'owner')
        && identity?.memberships?.every((row) => ['owner','admin','staff'].includes(row.role)));
    if (!ENABLE_CTS_FRONTEND || !isOwner || selectorContexts) return;
    let cancelled = false;
    void loadAuthorizedSportsContexts(supabase).then(async (contexts) => {
      const operationalId = await loadOperationalPreferredContextId(supabase, contexts);
      if (cancelled) return;
      setOperationalPreferredId(operationalId);
      setSelectorContexts(contexts);
    }).catch((error) => {
      logTechnicalAuthError('CONTEXT_LIST', error);
      if (!cancelled) {
        setSelectorError('No se pudieron verificar tus equipos.');
        setSelectorContexts([]);
      }
    });
    return () => { cancelled = true; };
  }, [authState.identity, authState.status, selectorContexts]);

  const chooseSportsContext = async (requestedId) => {
    const request = ++contextRequestRef.current;
    const userId = String(stateRef.current.session?.user?.id || '');
    setSelectedSportsContext(null);
    setSelectorBusy(true);
    setSelectorError('');
    try {
      const verified = await verifySelectableSportsContext(supabase, requestedId);
      if (request !== contextRequestRef.current
        || userId !== String(stateRef.current.session?.user?.id || '')) return;
      if (!operationalPreferredId
        || (verified.id === operationalPreferredId && verified.role !== 'owner')
        || (verified.id !== operationalPreferredId && verified.seasonStatus !== 'closed')) {
        throw new Error('Contexto no autorizado.');
      }
      if (request !== contextRequestRef.current
        || userId !== String(stateRef.current.session?.user?.id || '')) return;
      setSelectedSportsContext(verified);
    } catch (error) {
      if (request !== contextRequestRef.current) return;
      logTechnicalAuthError('CONTEXT_SELECTION', error);
      setSelectorError('El equipo ya no está autorizado. Vuelve a verificar tu acceso.');
      setSelectorContexts(null);
    } finally {
      setSelectorBusy(false);
    }
  };
  const returnToSelector = () => {
    contextRequestRef.current += 1;
    setShowSelector(true);
    setSelectedSportsContext(null);
    setSelectorContexts(null);
    setOperationalPreferredId('');
    setSelectorError('');
  };

  const preferredContext = findPreferredActiveContext(selectorContexts,
    operationalPreferredId || PREFERRED_ACTIVE_CTS_ID);
  const selectableContexts = (selectorContexts || []).filter((context) =>
    context.id === operationalPreferredId || context.seasonStatus === 'closed');
  useEffect(() => {
    const userId = String(authState.session?.user?.id || '');
    const key = `${userId}:${preferredContext?.id || ''}`;
    if (!ENABLE_CTS_FRONTEND || !userId || !preferredContext || showSelector
      || selectedSportsContext || selectorBusy || autoAttemptedRef.current === key) return;
    autoAttemptedRef.current = key;
    void chooseSportsContext(preferredContext.id);
  }, [authState.session?.user?.id, preferredContext?.id, showSelector,
    selectedSportsContext, selectorBusy]);

  if (authState.status === 'loading_session') {
    return <LoadingScreen message={signingOut ? 'Cerrando sesión…' : 'Comprobando sesión…'} />;
  }
  if (authState.status === 'resolving_identity') {
    return <LoadingScreen message="Verificando acceso…" />;
  }
  if (authState.status === 'unauthenticated') {
    return (
      <LoginScreen
        form={authForm}
        submitting={authSubmitting}
        error={authError}
        onChange={handleAuthFormChange}
        onSubmit={handleAuthSubmit}
      />
    );
  }
  if (authState.status === 'identity_error') {
    return (
      <AccessMessage
        title="No se pudo verificar el acceso"
        message="Ha ocurrido un problema temporal al comprobar tu identidad. Puedes reintentarlo o cerrar sesión."
        onRetry={retryIdentity}
        onSignOut={handleSignOut}
        signingOut={signingOut}
      />
    );
  }
  if (authState.status === 'denied') {
    return (
      <AccessMessage
        title="Acceso no habilitado"
        message="Esta cuenta no tiene actualmente un acceso activo a NEXO CLUB."
        onSignOut={handleSignOut}
        signingOut={signingOut}
      />
    );
  }
  const abpParams = new URLSearchParams(window.location.search);
  if (abpParams.has('abpVideo') && RESOLVED_STATUSES.has(authState.status)) {
    const allowed = authState.status === 'staff' || (authState.status === 'multiple_memberships' && authState.identity.memberships.every(row => ['owner','admin','staff'].includes(row.role)));
    if (!allowed) return <AccessMessage title="Acceso denegado" message="No tienes permisos para consultar este vídeo ABP." onSignOut={handleSignOut} signingOut={signingOut} />;
    const rawStart = abpParams.get('start');
    const startSeconds = rawStart !== null && /^\d{1,7}$/.test(rawStart) ? Number(rawStart) : null;
    return <Suspense fallback={<LoadingScreen message="Comprobando vídeo…" />}><AbpVideoAccessPage assetId={abpParams.get('abpVideo')} startSeconds={startSeconds} onSignOut={handleSignOut} /></Suspense>;
  }
  if (authState.status === 'multiple_memberships') {
    if (ENABLE_CTS_FRONTEND && authState.identity.memberships.some((row) => row.role === 'owner')
      && authState.identity.memberships.every((row) => ['owner','admin','staff'].includes(row.role))
      && selectorContexts === null) return <LoadingScreen message="Verificando equipo operativo…" />;
    if (ENABLE_CTS_FRONTEND && operationalPreferredId
      && authState.identity.memberships.every((row) => ['owner','admin','staff'].includes(row.role))) {
      if (selectedSportsContext) return <Suspense fallback={<LoadingScreen message="Cargando equipo…" />}>
        <StaffApp key={selectedSportsContext.id} controlledSession={authState.session}
          identity={authState.identity} selectedCtsId={selectedSportsContext.id}
          availableContexts={selectorContexts || []} onSelectContext={chooseSportsContext}
          onChangeTeam={returnToSelector} onControlledSignOut={handleSignOut} />
      </Suspense>;
      return <TeamSelector contexts={selectableContexts} preferredId={preferredContext?.id} onSelect={chooseSportsContext}
        onExit={handleSignOut} busy={selectorBusy || !selectorContexts} error={selectorError} />;
    }
    return (
      <AccessMessage
        title="Varios accesos autorizados"
        message="Tu cuenta tiene acceso a varios clubes. La selección de equipo estará disponible cuando se complete el aislamiento de datos. Por seguridad, todavía no se abre ningún espacio deportivo."
        onSignOut={handleSignOut}
        signingOut={signingOut}
      />
    );
  }
  if (authState.status === 'player') {
    return <PlayerApp client={supabase} identity={authState.identity} onRefreshIdentity={retryIdentity} onSignOut={handleSignOut} signingOut={signingOut} />;
  }
  if (authState.status === 'staff') {
    if (ENABLE_CTS_FRONTEND && authState.identity.membership?.role === 'owner') {
      if (selectorContexts === null) return <LoadingScreen message="Verificando equipo operativo…" />;
      if (!operationalPreferredId) return <AccessMessage
        title="Equipo operativo pendiente"
        message="Aún no hay un equipo operativo designado y autorizado para esta cuenta."
        onSignOut={handleSignOut} signingOut={signingOut} />;
      if (selectedSportsContext) return <Suspense fallback={<LoadingScreen message="Cargando equipo…" />}>
        <StaffApp key={selectedSportsContext.id} controlledSession={authState.session}
          identity={authState.identity} selectedCtsId={selectedSportsContext.id}
          availableContexts={selectorContexts || []} onSelectContext={chooseSportsContext}
          onChangeTeam={returnToSelector} onControlledSignOut={handleSignOut} />
      </Suspense>;
      return <TeamSelector contexts={selectableContexts} preferredId={preferredContext?.id} onSelect={chooseSportsContext}
        onExit={handleSignOut} busy={selectorBusy || !selectorContexts} error={selectorError} />;
    }
    if (ENABLE_CTS_FRONTEND && authState.identity.contexts?.length !== 1) {
      return <AccessMessage title="Seleccion de equipo pendiente"
        message="Tu cuenta necesita una seleccion explicita de equipo y temporada antes de abrir el espacio deportivo."
        onSignOut={handleSignOut} signingOut={signingOut} />;
    }
    if (ENABLE_CTS_FRONTEND) return <Suspense fallback={<LoadingScreen message="Cargando equipo…" />}>
      <StaffApp key={authState.identity.contexts[0].club_team_season_id}
        controlledSession={authState.session} identity={authState.identity}
        selectedCtsId={authState.identity.contexts[0].club_team_season_id}
        onControlledSignOut={handleSignOut} />
    </Suspense>;
    return (
      <Suspense fallback={<LoadingScreen message="Cargando NEXO CLUB…" />}>
        <StaffApp controlledSession={authState.session} identity={authState.identity}
          selectedCtsId={ENABLE_CTS_FRONTEND && authState.identity.contexts?.length === 1
            ? authState.identity.contexts[0].club_team_season_id : null}
          onControlledSignOut={handleSignOut} />
      </Suspense>
    );
  }

  return <LoadingScreen message="Comprobando acceso…" />;
}

export default AppAuthShell;
