import { StrictMode, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { MotionConfig } from 'motion/react';
import { AuthProvider } from './lib/AuthContext.jsx';
import { Layout } from './components/Layout.jsx';
import { NotFoundPage } from './components/States.jsx';
import './index.css';

// Every page is its own chunk, so Recharts ships only with the profile (SPEC §5).
const HomePage = lazy(() => import('./pages/HomePage.jsx'));
const MediaPage = lazy(() => import('./pages/MediaPage.jsx'));
const FranchisesPage = lazy(() => import('./pages/FranchisesPage.jsx'));
const FranchisePage = lazy(() => import('./pages/FranchisePage.jsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'));
const ExplorePage = lazy(() => import('./pages/ExplorePage.jsx'));
const CoopPage = lazy(() => import('./pages/CoopPage.jsx'));
const ArcadePage = lazy(() => import('./pages/ArcadePage.jsx'));
const PlayPage = lazy(() => import('./pages/PlayPage.jsx'));
const GalaxyPage = lazy(() => import('./pages/GalaxyPage.jsx'));
const StatusPage = lazy(() => import('./pages/StatusPage.jsx'));
const LoginPage = lazy(() => import('./pages/AuthPages.jsx').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/AuthPages.jsx').then((m) => ({ default: m.RegisterPage })));

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* "user" honours prefers-reduced-motion for every motion component. */}
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<HomePage />} />
              <Route path="media/:key" element={<MediaPage />} />
              <Route path="franchises" element={<FranchisesPage />} />
              <Route path="franchises/:slug" element={<FranchisePage />} />
              <Route path="profile/:username" element={<ProfilePage />} />
              <Route path="explore" element={<ExplorePage />} />
              <Route path="coop" element={<CoopPage />} />
              <Route path="arcade" element={<ArcadePage />} />
              <Route path="play/:slug" element={<PlayPage />} />
              <Route path="galaxy" element={<GalaxyPage />} />
              <Route path="status" element={<StatusPage />} />
              <Route path="login" element={<LoginPage />} />
              <Route path="register" element={<RegisterPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </MotionConfig>
  </StrictMode>,
);
