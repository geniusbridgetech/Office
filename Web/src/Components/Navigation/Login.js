import React from 'react'
import { Routes, Route } from 'react-router-dom'

import Login from "../Screen/Login/Login/Login";
import CPassword from "../Screen/Login/CPassword/CPassword";
import { Terms, Privacy } from "../Screen/Legal/Legal";
import { GuestJoin } from "../Screen/Meet/GuestMeet";
import DesktopSignIn from "../Screen/Login/DesktopSignIn";
import Download from "../Screen/Download/Download";
import ParentConsent from "../Screen/Parents/ParentConsent";
import IdVerify from "../Screen/IdCards/IdVerify";
import LiveOffice from "../Screen/Workspace3D/LiveOffice";
import AgreementSign from "../Screen/Agreements/AgreementSign";
import PayPage from "../Screen/Pay/PayPage";
import QrMenu from "../Screen/Business/restaurant/QrMenu";

export default function LoginAuth() {
    return (
        <Routes>
            <Route path="*" element={<Login />} />
            <Route path="/" element={<Login />} />
            <Route path="/Login" element={<Login />} />
            <Route path="/CPassword" element={<CPassword />} />
            <Route path="/Meet/:code" element={<GuestJoin />} />
            <Route path="/Consent/:token" element={<ParentConsent />} />
            <Route path="/ID/:token" element={<IdVerify />} />
            <Route path="/LiveOffice" element={<LiveOffice />} />
            <Route path="/Agreement/:token" element={<AgreementSign />} />
            <Route path="/Pay/:token" element={<PayPage />} />
            <Route path="/Menu/:token" element={<QrMenu />} />
            <Route path="/DesktopSignIn" element={<DesktopSignIn />} />
            <Route path="/Download" element={<Download />} />
            <Route path="/Terms" element={<Terms />} />
            <Route path="/Privacy" element={<Privacy />} />
        </Routes>
    )
}
