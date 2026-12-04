import { Outlet, Route, Routes } from 'react-router';
import NavBar from './components/NavBar.jsx';
import Footer from './components/Footer.jsx';
import AppShell from './components/shell/AppShell.jsx';
import Landing from './pages/Landing.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Summon from './pages/Summon.jsx';
import Graveyard from './pages/Graveyard.jsx';
import SummonDetail from './pages/SummonDetail.jsx';
import Tombstone from './pages/Tombstone.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import NotFound from './pages/NotFound.jsx';
import { AuthProvider } from './auth/AuthContext.jsx';
import RequireAuth from './auth/RequireAuth.jsx';
import GuestOnly from './auth/GuestOnly.jsx';

const mainCls = 'mx-auto w-full min-w-0 max-w-5xl flex-1 px-4 py-8 focus:outline-hidden';

function SkipLink() {
  return (
    <a href="#main-content" className="skip-link">
      Skip to main content
    </a>
  );
}

// Public pages (Landing, a public Tombstone, the 404): the navbar on top and the footer below.
function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip text-bone">
      <SkipLink />
      <NavBar />
      <main id="main-content" tabIndex={-1} className={mainCls}>
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

// Login and register supply their own brand and legal line (AuthLayout), so no navbar or footer.
function BareLayout() {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip text-bone">
      <SkipLink />
      <main id="main-content" tabIndex={-1} className={mainCls}>
        <Outlet />
      </main>
    </div>
  );
}

// The router (BrowserRouter) is provided by main.jsx.
//
// Three layouts. The pages behind sign-in (Dashboard, Summon, Graveyard, a summon's details) are
// shown inside the app shell: a sidebar and a top bar, and no public navbar or footer. RequireAuth
// wraps the shell, so a visitor who is not signed in is sent to /login before any of it is drawn.
export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Landing />} />
          <Route path="/tombstone/:slug" element={<Tombstone />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route element={<BareLayout />}>
          <Route
            path="/login"
            element={
              <GuestOnly>
                <Login />
              </GuestOnly>
            }
          />
          <Route
            path="/register"
            element={
              <GuestOnly>
                <Register />
              </GuestOnly>
            }
          />
        </Route>
        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/summon" element={<Summon />} />
          <Route path="/graveyard" element={<Graveyard />} />
          <Route path="/summons/:id" element={<SummonDetail />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
