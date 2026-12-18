import React from 'react';
import { Download, ShieldCheck } from 'lucide-react';
import { Card } from '../../Utils/ui';

const STEPS = [
  ['Download', 'Download the extension file below and unzip it into a folder you will keep (for example Documents/GBT Apply Assistant).'],
  ['Open extensions', 'In Chrome, open chrome://extensions and switch on "Developer mode" (top right).'],
  ['Load it', 'Click "Load unpacked" and choose the unzipped folder. Pin "GBT Apply Assistant" from the puzzle icon.'],
  ['Sign in', 'Click the extension icon and sign in with your GBT Office username and password.'],
  ['Apply', 'Sign in to the job site as the candidate yourself, open the application form, choose the candidate in the extension and click "Fill this application".'],
  ['Check and submit', 'Green = filled, amber = please check, red = needs you. Fix the red fields, then click the site\'s own Submit button.'],
  ['Log it', 'Click "Log as submitted". The record, answers and a screenshot are saved here and in the candidate\'s Marketing submissions.'],
];

export default function ExtensionSetup() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <Card className="lg:col-span-2 p-4">
        <div className="flex items-center gap-3">
          <img src="./gbt-apply-icon.png" alt="" width="44" height="44" className="rounded-xl shrink-0" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Install the GBT Apply Assistant</h2>
            <p className="text-sm text-slate-500 mt-0.5">Free Chrome extension. Works on Chrome, Edge and Brave on Windows and Mac.</p>
          </div>
        </div>
        <ol className="mt-4 space-y-3">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="flex gap-3">
              <span className="shrink-0 w-6 h-6 rounded-full bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300 text-xs font-semibold flex items-center justify-center">{i + 1}</span>
              <div className="text-sm">
                <div className="font-medium text-slate-900 dark:text-white">{title}</div>
                <div className="text-slate-600 dark:text-slate-400">{text}</div>
              </div>
            </li>
          ))}
        </ol>
        <a href="./gbt-apply-extension.zip" download
          className="mt-5 inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-sm font-medium bg-brand-600 hover:bg-brand-700 text-white">
          <Download size={16} aria-hidden="true" /> Download extension (.zip)
        </a>
      </Card>

      <Card className="p-4 h-fit">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
          <ShieldCheck size={16} className="text-emerald-600" aria-hidden="true" /> Rules it follows
        </h3>
        <ul className="mt-2 space-y-2 text-sm text-slate-600 dark:text-slate-400 list-disc pl-5">
          <li>Never clicks Submit — the recruiter always reviews first.</li>
          <li>Never ticks terms, consent or signature boxes.</li>
          <li>Never reads or saves passwords. Use a password manager for the candidate's job-site logins.</li>
          <li>Sponsorship and work-authorization answers come from each candidate's visa status.</li>
          <li>Gender, race, veteran and disability: the candidate's choice, or "decline to answer".</li>
          <li>Only fills empty fields; anything it is unsure about is marked for you.</li>
          <li>Does not solve CAPTCHAs — complete those yourself.</li>
        </ul>
      </Card>
    </div>
  );
}
