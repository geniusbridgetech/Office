import { appMode } from '../appMode';
import React, { useEffect, useMemo } from "react";
import { Helmet } from "react-helmet";

// Mapping of numeric user types to role labels
const USER_ROLE_LABELS = {
  1: "Admin",
  2: "HR",
  3: "Manager",
  4: "Recruiter",
  5: "Candidate",
};

/**
 * DynamicBrand Component
 * Dynamically updates document title, favicons, meta tags, and PWA icons based on application configuration and user role.
 *
 * @param {Object} props
 * @param {Object} props.config Configuration object containing application branding info & icon assets.
 */
function DynamicBrand({ config = {} }) {
  const {
    APP_NAME = "GeniusBridgeTech",
    ICO = "/favicon.ico",
    LOGO192 = "/logo192.png",
    LOGO512 = "/logo512.png",
  } = config || {};

  // Retrieve user role type safely from localStorage
  const userRoleType = useMemo(() => {
    try {
      const storedType = localStorage.getItem("user_type");
      return storedType !== null ? Number(storedType) : null;
    } catch {
      return null;
    }
  }, []);

  const userLabel = USER_ROLE_LABELS[userRoleType] || "";

  // Construct page title cleanly without leading spaces
  const title = useMemo(() => {
    if (appMode()) return `${appMode().name} – ${appMode().tagline}`;
    return userLabel
      ? `${userLabel} ${APP_NAME} – Innovate, Build & Scale`
      : `${APP_NAME} – Innovate, Build & Scale`;
  }, [userLabel, APP_NAME]);

  const description = `${APP_NAME} || Innovate, Build & Scale`;

  // Explicit side-effects to guarantee title and icon updates across all browser types and webviews
  useEffect(() => {
    document.title = title;
  }, [title]);

  useEffect(() => {
    if (!ICO) return;

    let link = document.querySelector("link[rel*='icon']");
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = ICO;
  }, [ICO]);

  useEffect(() => {
    const updateAppleIcon = (sizes, href) => {
      if (!href) return;
      let link = document.querySelector(`link[rel='apple-touch-icon'][sizes='${sizes}']`);
      if (!link) {
        link = document.createElement("link");
        link.rel = "apple-touch-icon";
        link.sizes = sizes;
        document.head.appendChild(link);
      }
      link.href = href;
    };

    updateAppleIcon("192x192", LOGO192);
    updateAppleIcon("512x512", LOGO512);
  }, [LOGO192, LOGO512]);

  return (
    <Helmet>
      <title>{title}</title>
      <meta name="description" content={description} />
      <meta name="application-name" content={APP_NAME} />
      <meta name="apple-mobile-web-app-title" content={APP_NAME} />

      {/* Open Graph Metadata for Social Sharing & Previews */}
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:site_name" content={APP_NAME} />

      {/* Favicon & Touch Icon Link Tags */}
      <link rel="icon" href={ICO} />
      <link rel="apple-touch-icon" sizes="192x192" href={LOGO192} />
      <link rel="apple-touch-icon" sizes="512x512" href={LOGO512} />
    </Helmet>
  );
}

export default React.memo(DynamicBrand);

