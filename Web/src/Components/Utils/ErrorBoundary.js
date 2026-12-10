import React from 'react';

/**
 * Safety net: if a screen crashes while drawing, show a small card with Try again / Reload instead of a white window.
 * The rest of the app (menu, top bar) keeps working. `resetKey` (the page address) clears it when the person moves on.
 * Used twice: around each screen (AuthLayout) and around the whole app (main.jsx), the last line of defence.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // keep it in the console for whoever is fixing it
    console.error('[screen crash]', this.props.name || 'screen', error, info?.componentStack);
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const whole = this.props.whole;
    const btn = 'h-9 px-4 rounded-lg text-[14px] font-bold cursor-pointer';
    return (
      <div data-screen-crash="1" role="alert" className={`${whole ? 'min-h-screen' : 'flex-1'} w-full flex items-center justify-center p-6 bg-white dark:bg-[#16151c]`}>
        <div className="max-w-md w-full text-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1e1c26] p-6 shadow-sm">
          <span className="mx-auto w-12 h-12 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex items-center justify-center text-[22px] font-black">!</span>
          <h1 className="mt-3 text-[20px] font-black text-slate-900 dark:text-white">{whole ? 'The app hit a problem' : 'This screen hit a problem'}</h1>
          <p className="mt-1.5 text-[14px] text-slate-600 dark:text-slate-300">
            {whole ? 'Reload to carry on. Your work on the server is safe.' : 'The rest of the app still works. Try again, or open another screen from the menu.'}
          </p>
          <p className="mt-3 text-[12px] font-mono text-slate-400 break-words line-clamp-3" title={String(error?.stack || error)}>{String(error?.message || error).slice(0, 200)}</p>
          <div className="mt-4 flex justify-center gap-2">
            {!whole && <button type="button" onClick={() => this.setState({ error: null })} className={`${btn} border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5`}>Try again</button>}
            <button type="button" onClick={() => window.location.reload()} className={`${btn} bg-brand-800 text-white hover:bg-[#4a2f9c]`}>Reload</button>
            {!whole && <button type="button" onClick={() => { window.location.hash = '#/Dashboard'; }} className={`${btn} border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5`}>Home</button>}
          </div>
        </div>
      </div>
    );
  }
}
