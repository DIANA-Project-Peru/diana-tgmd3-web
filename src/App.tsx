import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom'
import type { Role } from './domain/model.ts'
import { BlockedPage } from './pages/BlockedPage.tsx'
import { Layout } from './pages/Layout.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { RaterHome } from './pages/RaterHome.tsx'
import { EvaluatePage } from './pages/EvaluatePage.tsx'
import { LocalFilesProvider } from './state/LocalFilesProvider.tsx'
import { useProfile, useSession } from './state/session.ts'

// El evaluador no descarga las pantallas de gestión.
const UsersPage = lazy(() => import('./pages/UsersPage.tsx').then((m) => ({ default: m.UsersPage })))
const CampaignsPage = lazy(() => import('./pages/CampaignsPage.tsx').then((m) => ({ default: m.CampaignsPage })))
const CampaignPage = lazy(() => import('./pages/CampaignPage.tsx').then((m) => ({ default: m.CampaignPage })))
const SelectionPage = lazy(() => import('./pages/SelectionPage.tsx').then((m) => ({ default: m.SelectionPage })))
const AdjudicationPage = lazy(() => import('./pages/AdjudicationPage.tsx').then((m) => ({ default: m.AdjudicationPage })))

const HOME: Record<Role, string> = { rater: '/evaluaciones', adjudicator: '/campanas', supervisor: '/campanas', admin: '/campanas' }

function Home() { return <Navigate replace to={HOME[useProfile().role]} /> }

/** Comodidad de navegación; el permiso real lo aplican las reglas de Firestore. */
function Only({ roles }: { roles: Role[] }) {
  const { role } = useProfile()
  return roles.includes(role) ? <Suspense fallback={<p className="page muted">Cargando…</p>}><Outlet /></Suspense> : <Navigate replace to={HOME[role]} />
}

const router = createBrowserRouter([{
  element: <Layout />,
  children: [
    { element: <Only roles={['rater']} />, children: [{ path: '/evaluaciones', element: <RaterHome /> }, { path: '/evaluar/:id', element: <EvaluatePage /> }] },
    { element: <Only roles={['admin', 'supervisor', 'adjudicator']} />, children: [{ path: '/campanas', element: <CampaignsPage /> }, { path: '/campanas/:id', element: <CampaignPage /> }] },
    { element: <Only roles={['admin', 'supervisor']} />, children: [{ path: '/campanas/:id/intentos/:caseId', element: <SelectionPage /> }] },
    { element: <Only roles={['adjudicator']} />, children: [{ path: '/campanas/:id/adjudicar/:caseId', element: <AdjudicationPage /> }] },
    { element: <Only roles={['admin']} />, children: [{ path: '/usuarios', element: <UsersPage /> }] },
    { path: '*', element: <Home /> },
  ],
}])

export function App() {
  const { state } = useSession()
  if (state.kind === 'loading') return <p className="page muted" role="status">Cargando…</p>
  if (state.kind === 'anonymous') return <LoginPage />
  if (state.kind === 'blocked') return <BlockedPage />
  // La clave descarta los archivos abiertos al cambiar de usuario.
  return <LocalFilesProvider key={state.profile.uid}><RouterProvider router={router} /></LocalFilesProvider>
}
