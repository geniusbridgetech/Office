import React from 'react'
import { Routes, Route } from 'react-router-dom'

import Login from "../Screen/Login/Login/Login";
import CPassword from "../Screen/Login/CPassword/CPassword";
import { Terms, Privacy } from "../Screen/Legal/Legal";
import { GuestJoin } from "../Screen/Meet/GuestMeet";
import DesktopSignIn from "../Screen/Login/DesktopSignIn";

export default function LoginAuth() {
    return (
        <Routes>
            <Route path="*" element={<Login />} />
            <Route path="/" element={<Login />} />
            <Route path="/Login" element={<Login />} />
            <Route path="/CPassword" element={<CPassword />} />
            <Route path="/Meet/:code" element={<GuestJoin />} />
            <Route path="/DesktopSignIn" element={<DesktopSignIn />} />
            <Route path="/Terms" element={<Terms />} />
            <Route path="/Privacy" element={<Privacy />} />
        </Routes>
    )
}
