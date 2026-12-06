import { lazy, Suspense, type ReactNode } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { LoadingBlock, PageIntro } from './components/ui'
import { AppStatusProvider } from './context/AppStatusProvider'
import { OverviewPage } from './pages/OverviewPage'

// Chart-heavy pages are loaded on demand to keep the first load small.
const AudiogramPage = lazy(() => import('./pages/AudiogramPage').then((m) => ({ default: m.AudiogramPage })))
const PredictionPage = lazy(() => import('./pages/PredictionPage').then((m) => ({ default: m.PredictionPage })))
const DatasetPage = lazy(() => import('./pages/DatasetPage').then((m) => ({ default: m.DatasetPage })))
const ModelInsightsPage = lazy(() =>
  import('./pages/ModelInsightsPage').then((m) => ({ default: m.ModelInsightsPage })),
)
const HearingAidsPage = lazy(() => import('./pages/HearingAidsPage').then((m) => ({ default: m.HearingAidsPage })))
const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })))

function Page({ children }: { children: ReactNode }) {
  return <Suspense fallback={<LoadingBlock label="Loading page…" />}>{children}</Suspense>
}

function NotFound() {
  return (
    <PageIntro title="Page not found">
      That page doesn&rsquo;t exist.{' '}
      <Link className="text-accent-ink hover:underline" to="/">
        Go to the overview
      </Link>
      .
    </PageIntro>
  )
}

export default function App() {
  return (
    <AppStatusProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<OverviewPage />} />
          <Route
            path="audiogram"
            element={
              <Page>
                <AudiogramPage />
              </Page>
            }
          />
          <Route
            path="speech-discrimination"
            element={
              <Page>
                <PredictionPage />
              </Page>
            }
          />
          <Route
            path="dataset"
            element={
              <Page>
                <DatasetPage />
              </Page>
            }
          />
          <Route
            path="model"
            element={
              <Page>
                <ModelInsightsPage />
              </Page>
            }
          />
          <Route
            path="hearing-aids"
            element={
              <Page>
                <HearingAidsPage />
              </Page>
            }
          />
          <Route
            path="about"
            element={
              <Page>
                <AboutPage />
              </Page>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </AppStatusProvider>
  )
}
