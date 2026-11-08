import React from 'react'
import { Routes, Route } from 'react-router-dom'

import Login from "../Screen/Login/Login/Login";
import CPassword from "../Screen/Login/CPassword/CPassword";
import SignUp from "../Screen/Login/SignUp/SignUp";

export default function LoginAuth() {
    return (
        <Routes>
            <Route path="*" element={<Login />} />
            <Route path="/" element={<Login />} />
            <Route path="/Login" element={<Login />} />
            <Route path="/CPassword" element={<CPassword />} />
            <Route path="/SignUp" element={<SignUp />} />
        </Routes>
    )
}
