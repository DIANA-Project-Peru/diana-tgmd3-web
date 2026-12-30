import { lazy, Suspense } from 'react'
import { useParams, useLocation, createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom'
import type { Role } from './domain/model.ts'
import { BlockedPage } from './pages/BlockedPage.tsx'
import { Layout } from './pages/Layout.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { RaterHome } from './pages/RaterHome.tsx'
import { EvaluatePage } from './pages/EvaluatePage.tsx'
import { LocalFilesProvider } from './state/LocalFilesProvider.tsx'
import { DownloadsProvider } from './drive/DownloadsProvider.tsx'
import { DeliveryPage } from './pages/DeliveryPage.tsx'
import { useProfile, useSession } from './state/session.ts'

// El evaluador no descarga las pantallas de gestión.
const UsersPage = lazy(() => import('./pages/UsersPage.tsx').then((m) => ({ default: m.UsersPage })))
const CampaignsPage = lazy(() => import('./pages/CampaignsPage.tsx').then((m) => ({ default: m.CampaignsPage })))
const CampaignPage = lazy(() => import('./pages/CampaignPage.tsx').then((m) => ({ default: m.CampaignPage })))
const SelectionPage = lazy(() => import('./pages/SelectionPage.tsx').then((m) => ({ default: m.SelectionPage })))
const AdjudicationPage = lazy(() => import('./pages/AdjudicationPage.tsx').then((m) => ({ default: m.AdjudicationPage })))
const ReviewPage = lazy(() => import('./pages/ReviewPage.tsx').then((m) => ({ default: m.ReviewPage })))
const DistributionPage = lazy(() => import('./pages/DistributionPage.tsx').then((m) => ({ default: m.DistributionPage })))

const HOME: Record<Role, string> = { rater: '/evaluaciones', adjudicator: '/inicio', admin: '/inicio' }

function StudyRoute() {
  const { id } = useParams()
  return <CampaignPage key={id} />
}

function LegacyStudy() {
  const { pathname, search } = useLocation()
  return <Navigate replace to={pathname.replace('/campanas', '/estudios').replace('/adjudicar/', '/revisar/') + search} />
}

function Home() { return <Navigate replace to={HOME[useProfile().role]} /> }

/** Comodidad de navegación; el permiso real lo aplican las reglas de Firestore. */
function Only({ roles }: { roles: Role[] }) {
  const { role } = useProfile()
  return roles.includes(role) ? <Suspense fallback={<p className="page muted">Cargando…</p>}><Outlet /></Suspense> : <Navigate replace to={HOME[role]} />
}

const router = createBrowserRouter([{
  element: <Layout />,
  children: [
    { element: <Only roles={['rater']} />, children: [{ path: '/evaluaciones', element: <RaterHome /> }, { path: '/evaluar/:id', element: <EvaluatePage /> }, { path: '/descargas/:id', element: <DeliveryPage /> }] },
    { element: <Only roles={['admin', 'adjudicator']} />, children: [{ path: '/inicio', element: <CampaignsPage home /> }, { path: '/estudios', element: <CampaignsPage /> }, { path: '/estudios/:id', element: <StudyRoute /> }, { path: '/estudios/:id/revisar/:caseId', element: <AdjudicationPage /> }, { path: '/estudios/:id/revisar-individual/:caseId', element: <ReviewPage /> }] },
    { element: <Only roles={['admin']} />, children: [{ path: '/estudios/:id/intentos/:caseId', element: <SelectionPage /> }] },
    { element: <Only roles={['admin']} />, children: [{ path: '/usuarios', element: <UsersPage /> }, { path: '/distribucion', element: <DistributionPage /> }] },
    { path: '/campanas/*', element: <LegacyStudy /> },
    { path: '*', element: <Home /> },
  ],
}])

export function App() {
  const { state } = useSession()
  if (state.kind === 'loading') return <p className="page muted" role="status">Cargando…</p>
  if (state.kind === 'anonymous') return <LoginPage />
  if (state.kind === 'blocked') return <BlockedPage />
  // La clave descarta los archivos abiertos al cambiar de usuario.
  return <LocalFilesProvider key={state.profile.uid} uid={state.profile.uid}><DownloadsProvider><RouterProvider router={router} /></DownloadsProvider></LocalFilesProvider>
}
