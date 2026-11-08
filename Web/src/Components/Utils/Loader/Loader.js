import "./Loader.css";

export default function Loader() {
  return (
    <div className="loader-container">
      <div className="loader-visual">
        {/* Orbital Rings */}
        <div className="orbit-ring outer"></div>
        <div className="orbit-ring inner"></div>

        {/* Center Icon */}
        <div className="icon-center">
          <svg viewBox="0 0 100 100" className="chart-svg">
            <path
              className="chart-path"
              d="M20 70 L40 40 L60 55 L85 20"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>

      <div className="loader-brand">
        <h1 className="brand-text">{window.APP_NAME}</h1>
        <div className="status-line">
          <div className="status-progress"></div>
        </div>
      </div>
    </div>
  );
}