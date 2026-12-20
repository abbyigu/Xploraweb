import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { HelmetProvider } from 'react-helmet-async';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { Analytics } from '@vercel/analytics/react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BottomNav } from './components/BottomNav';
import { Header } from './components/Header';
import { HomeScreen } from './components/HomeScreen';
import { AccessibilityScreen } from './components/AccessibilityScreen';
import { CartProvider } from './context/CartContext';
import { supabase } from './lib/supabase';
import { analytics, initGtag, getAnalyticsConsent } from './lib/analytics';
import { CookieConsent } from './components/CookieConsent';
import { isGiftPath, redactGiftUrl } from './gift/giftPaths';
import './i18n';

function SkipLink() {
  const { t } = useTranslation();
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-[100] focus:bg-white focus:text-primary focus:px-4 focus:py-2 focus:rounded-lg focus:shadow-lg focus:font-medium focus:outline-2 focus:outline-primary"
    >
      {t('a11y.skipToContent')}
    </a>
  );
}
const ItineraryScreen        = lazy(() => import('./components/ItineraryScreen').then(m => ({ default: m.ItineraryScreen })));
const SharedItineraryScreen  = lazy(() => import('./components/SharedItineraryScreen').then(m => ({ default: m.SharedItineraryScreen })));
const NeighbourhoodsScreen   = lazy(() => import('./components/NeighbourhoodsScreen').then(m => ({ default: m.NeighbourhoodsScreen })));
const NeighbourhoodDetailScreen = lazy(() => import('./components/NeighbourhoodDetailScreen').then(m => ({ default: m.NeighbourhoodDetailScreen })));
const HotspotsScreen         = lazy(() => import('./components/SpotCollectionScreen').then(m => ({ default: m.HotspotsScreen })));
const PlacesWeLoveScreen     = lazy(() => import('./components/SpotCollectionScreen').then(m => ({ default: m.PlacesWeLoveScreen })));
const MichelinScreen         = lazy(() => import('./components/SpotCollectionScreen').then(m => ({ default: m.MichelinScreen })));
const ExperienceDetailScreen = lazy(() => import('./components/ExperienceDetailScreen').then(m => ({ default: m.ExperienceDetailScreen })));
const WelcomeScreen          = lazy(() => import('./components/WelcomeScreen').then(m => ({ default: m.WelcomeScreen })));
const SignupScreen            = lazy(() => import('./components/SignupScreen').then(m => ({ default: m.SignupScreen })));
const LoginScreen             = lazy(() => import('./components/LoginScreen').then(m => ({ default: m.LoginScreen })));
const ForgotPasswordScreen   = lazy(() => import('./components/ForgotPasswordScreen').then(m => ({ default: m.ForgotPasswordScreen })));
const ResetPasswordScreen    = lazy(() => import('./components/ResetPasswordScreen').then(m => ({ default: m.ResetPasswordScreen })));
const AccountSetupScreen     = lazy(() => import('./components/AccountSetupScreen').then(m => ({ default: m.AccountSetupScreen })));
const DashboardScreen        = lazy(() => import('./components/DashboardScreen').then(m => ({ default: m.DashboardScreen })));
const SavedScreen            = lazy(() => import('./components/SavedScreen').then(m => ({ default: m.SavedScreen })));
const NotificationsScreen    = lazy(() => import('./components/NotificationsScreen').then(m => ({ default: m.NotificationsScreen })));
const AboutScreen            = lazy(() => import('./components/AboutScreen').then(m => ({ default: m.AboutScreen })));
const CartScreen             = lazy(() => import('./components/CartScreen').then(m => ({ default: m.CartScreen })));
const MembershipScreen       = lazy(() => import('./components/MembershipScreen').then(m => ({ default: m.MembershipScreen })));
const BusinessLandingScreen  = lazy(() => import('./components/BusinessLandingScreen').then(m => ({ default: m.BusinessLandingScreen })));
const BusinessSignupScreen   = lazy(() => import('./components/BusinessSignupScreen').then(m => ({ default: m.BusinessSignupScreen })));
const BusinessLoginScreen    = lazy(() => import('./components/BusinessLoginScreen').then(m => ({ default: m.BusinessLoginScreen })));
const PrivacyScreen          = lazy(() => import('./components/PrivacyScreen').then(m => ({ default: m.PrivacyScreen })));
const TermsScreen            = lazy(() => import('./components/TermsScreen').then(m => ({ default: m.TermsScreen })));
const HowItWorksScreen       = lazy(() => import('./components/HowItWorksScreen').then(m => ({ default: m.HowItWorksScreen })));
const ContactScreen          = lazy(() => import('./components/ContactScreen').then(m => ({ default: m.ContactScreen })));
const FeedbackScreen         = lazy(() => import('./components/FeedbackScreen').then(m => ({ default: m.FeedbackScreen })));
const FaqScreen              = lazy(() => import('./components/FaqScreen').then(m => ({ default: m.FaqScreen })));
const NotFoundScreen         = lazy(() => import('./components/NotFoundScreen').then(m => ({ default: m.NotFoundScreen })));
// Christmas 2026 gift — private, themed routes rendered outside the site shell.
const GiftRoutes             = lazy(() => import('./gift/GiftRoutes'));

function AuthHandler() {
  const navigate = useNavigate();
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') navigate('/reset-password');
    });
    return () => subscription.unsubscribe();
  }, [navigate]);
  return null;
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) { window.scrollTo(0, 0); return; }
    // Route chunks may load after navigation. Observe until the anchor exists.
    const scroll = () => {
      const target = document.getElementById(hash.slice(1));
      if (!target) return false;
      target.scrollIntoView({ block: 'start' });
      return true;
    };
    if (scroll()) return;
    const observer = new MutationObserver(() => { if (scroll()) observer.disconnect(); });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pathname, hash]);
  return null;
}

function AnalyticsHandler() {
  const location = useLocation();

  // Page view on every route change
  useEffect(() => {
    analytics.pageView(redactGiftUrl(location.pathname + location.search));
  }, [location.pathname, location.search]);

  // Flush purchase/subscribe events after Stripe redirect
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.has('checkout_success') || params.has('subscribed') || params.has('booking')) {
      analytics.flushPending();
    }
  }, [location.search]);

  return null;
}

function LanguageSync() {
  const { i18n } = useTranslation();
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session?.user) return;
      supabase.from('profiles').select('language').eq('id', session.user.id).single().then(({ data }) => {
        if (data?.language) {
          i18n.changeLanguage(data.language);
          document.documentElement.lang = data.language;
        }
      });
    });
  }, []);
  return null;
}

function GtagLoader() {
  useEffect(() => {
    // Google Analytics sets cookies, so it loads only after the visitor opted in (see CookieConsent).
    if (getAnalyticsConsent() !== 'granted') return;
    // Gift links carry private tokens — never load Google Analytics there.
    if (isGiftPath(window.location.pathname)) return;
    const id = requestIdleCallback(() => initGtag(), { timeout: 3000 });
    return () => cancelIdleCallback(id);
  }, []);
  return null;
}

// Gift pages (/g/…, /gift/…) get their own full-screen layout; every other
// route renders the normal site shell exactly as before.
function GiftOrSite({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  if (!isGiftPath(pathname)) return <>{children}</>;
  return (
    <main id="main-content" tabIndex={-1} className="outline-none">
      <Suspense fallback={<div className="min-h-screen" style={{ background: '#F5EEE0' }} />}>
        <GiftRoutes />
      </Suspense>
    </main>
  );
}

// GA never loads on gift pages, so the consent banner isn't needed there
// (and on phones it would cover the "Open your letter" button).
function SiteCookieConsent() {
  const { pathname } = useLocation();
  return isGiftPath(pathname) ? null : <CookieConsent />;
}

export default function App() {
  return (
    <HelmetProvider>
    <CartProvider>
    <BrowserRouter>
      <ScrollToTop />
      <AuthHandler />
      <LanguageSync />
      <AnalyticsHandler />
      <GtagLoader />
      <GiftOrSite>
      <div className="min-h-screen bg-background">
        <SkipLink />
        <Header />
        <main id="main-content" tabIndex={-1} className="outline-none">
        <div className="md:max-w-none max-w-md mx-auto relative">
          <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>}>
            <Routes>
              <Route path="/" element={<HomeScreen />} />
              <Route path="/home" element={<Navigate to="/" replace />} />
              <Route path="/neighbourhoods" element={<NeighbourhoodsScreen />} />
              <Route path="/neighbourhoods/:slug" element={<NeighbourhoodDetailScreen />} />
              <Route path="/hotspots" element={<HotspotsScreen />} />
              <Route path="/loved" element={<PlacesWeLoveScreen />} />
              <Route path="/michelin" element={<MichelinScreen />} />
              <Route path="/about" element={<AboutScreen />} />
              <Route path="/welcome" element={<WelcomeScreen />} />
              <Route path="/signup" element={<SignupScreen />} />
              <Route path="/login" element={<LoginScreen />} />
              <Route path="/forgot-password" element={<ForgotPasswordScreen />} />
              <Route path="/reset-password" element={<ResetPasswordScreen />} />
              <Route path="/account-setup" element={<AccountSetupScreen />} />
              <Route path="/account" element={<Navigate to="/dashboard" replace />} />
              <Route path="/itinerary" element={<ItineraryScreen />} />
              <Route path="/i/:slug" element={<SharedItineraryScreen />} />
              <Route path="/experience/:id" element={<ExperienceDetailScreen />} />
              <Route path="/notifications" element={<NotificationsScreen />} />
              <Route path="/cart" element={<CartScreen />} />
              <Route path="/membership" element={<MembershipScreen />} />
              <Route path="/business" element={<BusinessLandingScreen />} />
              <Route path="/business/signup" element={<BusinessSignupScreen />} />
              <Route path="/business/login" element={<BusinessLoginScreen />} />
              <Route path="/business/dashboard" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<DashboardScreen />} />
              <Route path="/saved" element={<SavedScreen />} />
              <Route path="/privacy" element={<PrivacyScreen />} />
              <Route path="/accessibility" element={<AccessibilityScreen />} />
              <Route path="/terms" element={<TermsScreen />} />
              <Route path="/how-it-works" element={<HowItWorksScreen />} />
              <Route path="/contact" element={<ContactScreen />} />
              <Route path="/feedback" element={<FeedbackScreen />} />
              <Route path="/faq" element={<FaqScreen />} />
              <Route path="*" element={<NotFoundScreen />} />
            </Routes>
          </Suspense>
        </div>
        </main>
        <BottomNav />
      </div>
      </GiftOrSite>
      <SiteCookieConsent />
      <SpeedInsights beforeSend={(e) => ({ ...e, url: redactGiftUrl(e.url) })} />
      <Analytics beforeSend={(e) => ({ ...e, url: redactGiftUrl(e.url) })} />
    </BrowserRouter>
    </CartProvider>
    </HelmetProvider>
  );
}

