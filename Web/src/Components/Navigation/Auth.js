import React from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Terms, Privacy } from '../Screen/Legal/Legal';
import AuthLayout from '../Layout/AuthLayout';
import Home from '../Screen/Home/Home';
import Sales from '../Screen/Sales/Sales';
import Users from '../Screen/Users/Users';
import Shifts from '../Screen/Shifts/Shifts';
import Marketing from '../Screen/Marketing/Marketing';
import Resumes from '../Screen/Resumes/Resumes';
import BGC from '../Screen/BGC/BGC';
import Placement from '../Screen/Placement/Placement';
import Pipeline from '../Screen/Pipeline/Pipeline';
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
import CallProvider from '../Calls/CallProvider';
import PersonalHome from '../Screen/Home/PersonalHome';
import CandidateHome from '../Screen/Home/CandidateHome';
import { GuestShell } from '../Screen/Meet/GuestMeet';
import DesktopSignIn from '../Screen/Login/DesktopSignIn';
import { isPersonal } from '../Utils/workspace';
import { appMode, appAvailable, pathAllowed, suiteUrl } from '../Utils/appMode';

/** Shown at a one-app address (mail., meet., …) when this kind of account doesn't have that app. */
function AppUnavailable({ app }) {
  const office = suiteUrl('office');
  return (
    <AuthLayout>
      <div className="max-w-lg mx-auto mt-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#222529] p-6 text-center">
        <h1 className="text-[22px] font-black text-slate-900 dark:text-white">{app.label} isn’t part of your account</h1>
        <p className="mt-2 text-[15px] text-slate-600 dark:text-slate-300">You are signed in, but your account doesn’t include {app.name}. Use the profile button to sign out, or open the full app.</p>
        {office && <a href={office} className="mt-4 inline-flex h-10 px-4 items-center rounded-lg bg-[#4a154b] text-white font-bold">Open GBT Office</a>}
      </div>
    </AuthLayout>
  );
}

export default function Auth() {
  const userType = getCurrentUserType();
  const mgmt = isManagementType(userType);

  // Terms and Privacy are full pages of their own (no workspace frame)
  const { pathname } = useLocation();
  if (pathname === '/Terms') return <Terms />;
  if (pathname === '/Privacy') return <Privacy />;
  // The desktop app opens this page in the browser, where someone may already be signed in
  if (pathname === '/DesktopSignIn') return <DesktopSignIn />;

  // Meeting guests (no account): only their meeting
  if (userType === 9) return <GuestShell />;

  // One-app addresses (mail., meet., docs., excel., attendance., chat.): only that app's pages, plus the profile
  const one = appMode();
  if (one) {
    if (!appAvailable({ candidate: userType === 5, personal: isPersonal() })) return <AppUnavailable app={one} />;
    if (!pathAllowed(pathname)) return <Navigate to={one.home} replace />;
  }

  // Candidates: their application, chat with their own staff, mail and files (the server enforces the same list)
  if (userType === 5) {
    return (
      <AuthLayout>
        <CallProvider>
          <Routes>
            <Route path="/" element={<CandidateHome />} />
            <Route path="/Home" element={<CandidateHome />} />
            <Route path="/Profile" element={<Profile />} />
            <Route path="/GBTConnect" element={<GBTConnect />} />
            <Route path="/Mail" element={<Mail />} />
            <Route path="/Mail/:folder" element={<Mail />} />
            <Route path="/Mail/:folder/:thread" element={<Mail />} />
            <Route path="/Docs" element={<Docs />} />
            <Route path="/Docs/:id" element={<Docs />} />
            <Route path="/Sheets" element={<Sheets />} />
            <Route path="/Sheets/:id" element={<Sheets />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </CallProvider>
      </AuthLayout>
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
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/Home" element={<Home />} />
        <Route path="/Profile" element={<Profile />} />
        <Route path="/Pipeline" element={<Pipeline />} />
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
        <Route path="/Playbooks" element={<Playbooks />} />
        <Route path="/Playbooks/run/:runId" element={<Playbooks />} />
        <Route path="/Meet" element={<Meet />} />
        <Route path="/Meet/:code" element={<Meet />} />
        <Route path="/Chat" element={<Navigate to="/GBTConnect" replace />} />
        <Route path="/Connect" element={<Navigate to="/GBTConnect" replace />} />

        {/* Department screens — the server decides who may load data in each */}
        <Route path="/Sales" element={<Sales />} />
        <Route path="/Resumes" element={<Resumes />} />
        <Route path="/Resume" element={<Navigate to="/Resumes" replace />} />
        {/* Marketing: Admin, HR and Managers only — staff (type 4) are sent to the dashboard */}
        <Route path="/Marketing" element={mgmt ? <Marketing /> : <Navigate to="/" replace />} />
        <Route path="/Applications" element={<Applications />} />
        <Route path="/Placement" element={<Placement />} />
        <Route path="/BGC" element={<BGC />} />

        {/* HR / Managers directories are filtered views of Users */}
        {mgmt && <Route path="/HR" element={<Users initialRoleFilter="2" />} />}
        {mgmt && <Route path="/Managers" element={<Users initialRoleFilter="3" />} />}

        {userType === 1 && <Route path="/Logs" element={<SystemLogs />} />}
        {userType === 1 && <Route path="/SystemLogs" element={<SystemLogs />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </CallProvider>
    </AuthLayout>
  );
}
