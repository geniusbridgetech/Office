import React, { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Terms, Privacy } from '../Screen/Legal/Legal';
import Download from '../Screen/Download/Download';
import AuthLayout from '../Layout/AuthLayout';
import Home from '../Screen/Home/Home';
import Sales from '../Screen/Sales/Sales';
import Users from '../Screen/Users/Users';
import Shifts from '../Screen/Shifts/Shifts';
import Marketing from '../Screen/Marketing/Marketing';
import Resumes from '../Screen/Resumes/Resumes';
import AutoApply from '../Screen/AutoApply/AutoApply';
import ResumeMaker from '../Screen/ResumeMaker/ResumeMaker';
import Capture from '../Screen/Capture/Capture';
import ScreenShare from '../Utils/ScreenShare/ScreenShare';
import BGC from '../Screen/BGC/BGC';
import Placement from '../Screen/Placement/Placement';
import { getCurrentUserType, isManagementType } from '../Utils/roles';
import Attendance from '../Screen/Attendance/Attendance';
import GBTConnect from '../Screen/GBTConnect/GBTConnect';
import Profile from '../Screen/Profile/Profile';
import SystemLogs from '../Screen/Logs/SystemLogs';
import Applications from '../Screen/Applications/Applications';
import Meet from '../Screen/Meet/Meet';
import Activity from '../Screen/Activity/Activity';
import Mail from '../Screen/Office/Mail/Mail';
import Docs from '../Screen/Office/Docs/Docs';
import Sheets from '../Screen/Office/Sheets/Sheets';
import Playbooks from '../Screen/Playbooks/Playbooks';
import Agents from '../Screen/Agents/Agents';
import { BotPage } from '../Screen/Agents/GBTBot';
import CalendarPage from '../Screen/Calendar/Calendar';
import WorkReports from '../Screen/Reports/Reports';
import Tickets from '../Screen/Tickets/Tickets';
import Board from '../Screen/Dashboard/Board';
import CandidateUpdates from '../Screen/Progress/CandidateUpdates';
import WebsiteInbox from '../Screen/Website/Website';
import Parents from '../Screen/Parents/Parents';
import FestivalsPage from '../Screen/Festivals/Festivals';
import SocialPage from '../Screen/Social/Social';
import CamerasPage from '../Screen/Cameras/Cameras';
import SecurityPage from '../Screen/Security/Security';
import LoginHistory from '../Screen/LoginHistory/LoginHistory';
import IdCards from '../Screen/IdCards/IdCards';
import IdVerify from '../Screen/IdCards/IdVerify';
import QrMenu from '../Screen/Business/restaurant/QrMenu';
import LiveOffice from '../Screen/Workspace3D/LiveOffice';
import LinkedInLeads from '../Screen/Leads/LinkedInLeads';
import LinkedInBot from '../Screen/Leads/LinkedInBot';
import SalesCrew from '../Screen/SalesCrew/SalesCrew';
import Payments from '../Screen/Payments/Payments';
import ParentConsent from '../Screen/Parents/ParentConsent';
import AgreementSign from '../Screen/Agreements/AgreementSign';
import PayPage from '../Screen/Pay/PayPage';
import MyCandidates from '../Screen/Recruiter/MyCandidates';
import Hiring from '../Screen/Hiring/Hiring';
import HrDesk from '../Screen/Hr/HrDesk';
import Voice from '../Screen/Voice/Voice';
import Dashboard from '../Screen/Dashboard/Dashboard';
import MyInterviews from '../Screen/Interviews/MyInterviews';
import MyDailyReport from '../Screen/Interviews/MyDailyReport';
import MyTasks from '../Screen/Interviews/MyTasks';
import Billing from '../Screen/Billing/Billing';
import Calling from '../Screen/Calling/Calling';
import Expenses from '../Screen/Expenses/Expenses';
import Hotel from '../Screen/Business/Hotel';
import Restaurant, { RestaurantHome } from '../Screen/Business/Restaurant';
import Erp from '../Screen/Business/Erp';
import Payroll from '../Screen/Payroll/Payroll';
import CallProvider from '../Calls/CallProvider';
import RemoteProvider from '../Remote/RemoteProvider';
import GBTDesk from '../Screen/Remote/GBTDesk';
import Workspace3D from '../Screen/Workspace3D/Workspace3D';
import VoiceProvider from '../Voice/VoiceProvider';
import { hasCloudVoice, cloudVoiceReady } from '../Voice/voiceApi';
import Phone from '../Screen/Phone/Phone';
import CallingApp from '../Screen/Phone/CallingApp';
import PersonalHome from '../Screen/Home/PersonalHome';
import CandidateHome from '../Screen/Home/CandidateHome';
import { GuestShell } from '../Screen/Meet/GuestMeet';
import DesktopSignIn from '../Screen/Login/DesktopSignIn';
import { isPersonal } from '../Utils/workspace';
import { appMode, appAvailable, pathAllowed, suiteUrl, hrPayrollAllowed } from '../Utils/appMode';
import { hasCategory } from '../Utils/workspaceCategories';

/** Shown at a one-app address (mail., meet., …) when this kind of account doesn't have that app. */
function AppUnavailable({ app }) {
  const office = suiteUrl('office');
  return (
    <AuthLayout>
      <div className="max-w-lg mx-auto mt-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] p-6 text-center">
        <h1 className="text-[22px] font-black text-slate-900 dark:text-white">{app.label} isn’t part of your account</h1>
        <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-300">You are signed in, but your account doesn’t include {app.name}. Use the profile button to sign out, or open the full app.</p>
        {office && <a href={office} className="mt-4 inline-flex h-10 px-4 items-center rounded-lg bg-brand-800 text-white font-bold">Open GBT Office</a>}
      </div>
    </AuthLayout>
  );
}

export default function Auth() {
  const userType = getCurrentUserType();
  const restaurantHome = [1, 2, 3, 4].includes(userType) && hasCategory('restaurant');
  const mgmt = isManagementType(userType);
  // Cloud Voice can be switched on or off for me while I am signed in (AuthLayout announces it)
  const [cloudVoice, setCloudVoice] = useState(hasCloudVoice());
  useEffect(() => {
    const sync = () => setCloudVoice(hasCloudVoice());
    window.addEventListener('cloud_voice_changed', sync);
    return () => window.removeEventListener('cloud_voice_changed', sync);
  }, []);

  // Terms and Privacy are full pages of their own (no workspace frame)
  const { pathname } = useLocation();
  if (pathname === '/Terms') return <Terms />;
  if (pathname === '/Privacy') return <Privacy />;
  if (pathname === '/Download') return <Download />;
  // A parent's consent link, opened on a device where someone is signed in: the same page, nothing of the account
  if (pathname.startsWith('/Consent/')) return <ParentConsent />;
  // An ID card's QR code, scanned on a device where someone is signed in: the same page
  if (pathname.startsWith('/ID/')) return <IdVerify />;
  // A restaurant's QR menu, opened on a device where someone is signed in: the same guest page
  if (pathname.startsWith('/Menu/')) return <QrMenu />;
  // The live 3D office for the company website: the public, view-only page even when someone is signed in
  if (pathname === '/LiveOffice') return <LiveOffice />;
  // A candidate's agreement link, the same way
  if (pathname.startsWith('/Agreement/')) return <AgreementSign />;
  // A candidate's payment link, the same way
  if (pathname.startsWith('/Pay/')) return <PayPage />;
  // The desktop app opens this page in the browser, where someone may already be signed in
  if (pathname === '/DesktopSignIn') return <DesktopSignIn />;

  // Meeting guests (no account): only their meeting
  if (userType === 9) return <GuestShell />;

  // One-app addresses (mail., meet., docs., excel., attendance., chat.): only that app's pages, plus the profile
  const one = appMode();
  if (one) {
    if (!appAvailable({ candidate: userType === 5, personal: isPersonal() })) return <AppUnavailable app={one} />;
    // Right after sign-in (and on a fresh start) staff land on the Team board; Home is the next icon
    if (!pathAllowed(pathname)) return <Navigate to={one.id === 'sales' && (pathname === '/' || pathname === '/Home') && one.paths.includes('/Board') ? '/Board' : one.home} replace />;
  }

  // Candidates: their application, chat with their own staff, mail and files (the server enforces the same list)
  if (userType === 5) {
    return (
      <AuthLayout>
        <CallProvider>
          <Routes>
            <Route path="/" element={<CandidateHome />} />
            <Route path="/Home" element={<CandidateHome />} />
            <Route path="/MyInterviews" element={<MyInterviews />} />
            <Route path="/MyReport" element={<MyDailyReport />} />
            <Route path="/MyTasks" element={<MyTasks />} />
            <Route path="/Profile" element={<Profile />} />
            <Route path="/GBTConnect" element={<GBTConnect />} />
            <Route path="/Mail" element={<Mail />} />
            <Route path="/Mail/:folder" element={<Mail />} />
            <Route path="/Mail/:folder/:thread" element={<Mail />} />
            <Route path="/Docs" element={<Docs />} />
            <Route path="/Docs/:id" element={<Docs />} />
            <Route path="/Sheets" element={<Sheets />} />
            <Route path="/Sheets/:id" element={<Sheets />} />
            <Route path="/LoginHistory" element={<LoginHistory />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </CallProvider>
      </AuthLayout>
    );
  }

  // Calling users (type 6): only their phone app, Home and Dialer, on the one number an Admin gave them.
  // No menus, rail or other apps (so no Phone or Calling entries either).
  if (userType === 6) {
    return (
      <VoiceProvider enabled fullScreen>
        <CallingApp />
      </VoiceProvider>
    );
  }

  // Personal spaces: just Docs, Sheets, Mail and the profile (no chat, calls or company pages)
  if (isPersonal()) {
    return (
      <AuthLayout>
        <Routes>
          <Route path="/" element={<PersonalHome />} />
          <Route path="/Home" element={<PersonalHome />} />
          <Route path="/Profile" element={<Profile />} />
          <Route path="/Mail" element={<Mail />} />
          <Route path="/Mail/:folder" element={<Mail />} />
          <Route path="/Mail/:folder/:thread" element={<Mail />} />
          <Route path="/Docs" element={<Docs />} />
          <Route path="/Docs/:id" element={<Docs />} />
          <Route path="/Sheets" element={<Sheets />} />
          <Route path="/Sheets/:id" element={<Sheets />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <CallProvider>
      {/* GBT Cloud Voice: the company phone, for the people an Admin gave it to (the call box shows on every screen) */}
      <VoiceProvider enabled={cloudVoice}>
      {/* Remote connect and PC activity: this PC can be seen/controlled by an Admin, and reports its activity */}
      <RemoteProvider>
      <Routes>
        {/* a restaurant workspace opens on its own clean dashboard */}
        <Route path="/" element={restaurantHome ? <RestaurantHome /> : <Home />} />
        <Route path="/Home" element={restaurantHome ? <RestaurantHome /> : <Home />} />
        <Route path="/Profile" element={<Profile />} />
        <Route path="/Pipeline" element={<Navigate to="/Home" replace />} />
        <Route path="/Attendance" element={<Attendance />} />
        <Route path="/Attendees" element={<Navigate to="/Attendance" replace />} />
        <Route path="/Attendies" element={<Navigate to="/Attendance" replace />} />
        <Route path="/Users" element={<Users />} />
        <Route path="/Shifts" element={<Shifts />} />
        <Route path="/GBTConnect" element={<GBTConnect />} />
        <Route path="/Activity" element={<Activity />} />
        <Route path="/Mail" element={<Mail />} />
        <Route path="/Mail/:folder" element={<Mail />} />
        <Route path="/Mail/:folder/:thread" element={<Mail />} />
        <Route path="/Docs" element={<Docs />} />
        <Route path="/Docs/:id" element={<Docs />} />
        <Route path="/Sheets" element={<Sheets />} />
        <Route path="/Sheets/:id" element={<Sheets />} />
        <Route path="/Calendar" element={<CalendarPage />} />
        <Route path="/Reports" element={<WorkReports />} />
        <Route path="/Website" element={<WebsiteInbox />} />
        {[1, 2, 3, 4].includes(userType) && <Route path="/Social" element={<SocialPage />} />}
        <Route path="/Parents" element={<Parents />} />
        {[1, 2, 3, 4].includes(userType) && <Route path="/Voice" element={<Voice />} />}
        {[1, 2, 3, 4].includes(userType) && <Route path="/Tickets" element={<Tickets />} />}
        {[1, 2, 3, 4].includes(userType) && <Route path="/Board" element={<Board />} />}
        {[1, 2, 3, 4].includes(userType) && <Route path="/HR" element={<HrDesk />} />}
        {[1, 2, 3, 4].includes(userType) && <Route path="/HR/:view" element={<HrDesk />} />}
        <Route path="/LinkedInLeads" element={<LinkedInLeads />} />
        <Route path="/SalesCrew" element={<SalesCrew />} />
        <Route path="/Payments" element={<Payments />} />
        <Route path="/LinkedInBot" element={getCurrentUserType() === 4 && String(JSON.parse(localStorage.getItem('userdata') || '{}')?.team || '').toUpperCase() === 'SALES' ? <LinkedInBot /> : <Navigate to="/" replace />} />
        <Route path="/CandidateUpdates" element={<CandidateUpdates />} />
        {/* the work browser, its report and live screens were taken out (Dec 2026): old links go home */}
        {['/Browser', '/BrowsingReport', '/BrowserHistory'].map((p) => <Route key={p} path={p} element={<Navigate to="/" replace />} />)}
        {/* Capture: everyone's screen, live, while their desktop app is open (Admin and Sub Admins only) */}
        <Route path="/Capture" element={userType === 1 ? <Capture /> : <Navigate to="/" replace />} />
        <Route path="/LiveScreens" element={<Navigate to="/Capture" replace />} />
        <Route path="/Dashboard" element={restaurantHome ? <RestaurantHome /> : <Dashboard />} />
        <Route path="/Billing" element={userType === 1 ? <Billing /> : <Navigate to="/" replace />} />
        <Route path="/Expenses" element={userType === 1 ? <Expenses /> : <Navigate to="/" replace />} />
        {/* made for what the workspace is for: only there (appMode adds the path when the workspace chose it) */}
        {[1, 2, 3, 4].includes(userType) && hasCategory('hotel') && <Route path="/Hotel" element={<Hotel />} />}
        {[1, 2, 3, 4].includes(userType) && hasCategory('restaurant') && <Route path="/Restaurant" element={<Restaurant />} />}
        {[1, 2, 3, 4].includes(userType) && hasCategory('erp') && <Route path="/ERP" element={<Erp />} />}
        <Route path="/Payroll" element={userType === 1 || (userType === 2 && hrPayrollAllowed()) ? <Payroll /> : <Navigate to="/" replace />} />
        <Route path="/Calling" element={userType === 1 ? <Calling /> : <Navigate to="/" replace />} />
        <Route path="/Phone" element={cloudVoice || (getCurrentUserType() === 1 && cloudVoiceReady()) ? <Phone /> : <Navigate to="/" replace />} />
        <Route path="/GBTDesk" element={[1, 2, 3, 4].includes(userType) ? <GBTDesk /> : <Navigate to="/" replace />} />
        <Route path="/OfficePCs" element={<Navigate to="/GBTDesk" replace />} />
        <Route path="/Workspace3D" element={[1, 2, 3, 4].includes(userType) ? <Workspace3D /> : <Navigate to="/" replace />} />
        <Route path="/Hiring" element={[1, 2, 3].includes(userType) ? <Hiring /> : <Navigate to="/" replace />} />
        <Route path="/Agents" element={<Agents />} />
        <Route path="/Bot" element={<BotPage />} />
        <Route path="/Playbooks" element={<Playbooks />} />
        <Route path="/Playbooks/run/:runId" element={<Playbooks />} />
        <Route path="/Meet" element={<Meet />} />
        <Route path="/Meet/:code" element={<Meet />} />
        <Route path="/Chat" element={<Navigate to="/GBTConnect" replace />} />
        <Route path="/Connect" element={<Navigate to="/GBTConnect" replace />} />

        {/* Department screens — the server decides who may load data in each */}
        <Route path="/Sales" element={<Sales />} />
        <Route path="/MyCandidates" element={<MyCandidates />} />
        <Route path="/Resumes" element={<Resumes />} />
        <Route path="/Resume" element={<Navigate to="/Resumes" replace />} />
        <Route path="/AutoApply" element={<AutoApply />} />
        <Route path="/ResumeMaker" element={<ResumeMaker />} />
        {/* Marketing: Admin, HR and Managers only — staff (type 4) are sent to the dashboard */}
        <Route path="/Marketing" element={mgmt ? <Marketing /> : <Navigate to="/" replace />} />
        <Route path="/Applications" element={<Applications />} />
        <Route path="/Placement" element={<Placement />} />
        <Route path="/BGC" element={<BGC />} />

        {/* HR / Managers directories are filtered views of Users */}
        {mgmt && <Route path="/HR" element={<Users initialRoleFilter="2" />} />}
        {mgmt && <Route path="/Managers" element={<Users initialRoleFilter="3" />} />}

        {(userType === 1 || userType === 2) && <Route path="/Festivals" element={<FestivalsPage />} />}
        {userType === 1 && <Route path="/Cameras" element={<CamerasPage />} />}
        {userType === 1 && <Route path="/Security" element={<SecurityPage />} />}
        <Route path="/LoginHistory" element={<LoginHistory />} />{/* the page itself says "not allowed" to anyone but Admin and Sub Admin */}
        {mgmt && <Route path="/IdCards" element={<IdCards />} />}
        {userType === 1 && <Route path="/Logs" element={<SystemLogs />} />}
        {userType === 1 && <Route path="/SystemLogs" element={<SystemLogs />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {/* live capture of this computer's screen while the app is open (desktop app, staff) */}
      <ScreenShare />
      </RemoteProvider>
      </VoiceProvider>
      </CallProvider>
    </AuthLayout>
  );
}
