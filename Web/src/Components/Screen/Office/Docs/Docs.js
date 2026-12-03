import React from 'react';
import { useParams } from 'react-router-dom';
import { FileHome } from '../officeCommon';
import DocEditor from './DocEditor';
import { importDocFile, downloadDoc } from './docFiles';

const today = () => new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const doc = (html) => ({ html, page: { size: 'A4', margin: 72 } });

const TEMPLATES = [
  {
    name: 'Meeting notes', description: 'Agenda, notes, actions',
    content: doc(`<h1>Meeting notes</h1><p><span style="color:#666666">${today()}</span></p><h3>Attendees</h3><ul><li><br></li></ul><h3>Agenda</h3><ol><li><br></li></ol><h3>Notes</h3><p><br></p><h3>Action items</h3><ul class="checklist"><li><br></li></ul>`),
  },
  {
    name: 'Letter', description: 'Formal business letter',
    content: doc(`<p><b>GeniusBridgeTech</b></p><p><span style="color:#666666">${today()}</span></p><p><br></p><p>Dear [Name],</p><p><br></p><p>[Write your letter here.]</p><p><br></p><p>Sincerely,</p><p><br></p><p>[Your name]<br>[Your title]</p>`),
  },
  {
    name: 'Offer letter', description: 'Job offer for a candidate',
    content: doc(`<h1>Offer of employment</h1><p>${today()}</p><p><br></p><p>Dear [Candidate name],</p><p>We are pleased to offer you the position of <b>[Job title]</b> with <b>[Client / company]</b>, starting on <b>[Start date]</b>.</p><table><tbody><tr><th>Position</th><td>[Job title]</td></tr><tr><th>Location</th><td>[City, State / Remote]</td></tr><tr><th>Rate</th><td>[$ per hour / year]</td></tr><tr><th>Employment type</th><td>[W2 / C2C / 1099]</td></tr></tbody></table><p>Please sign and return this letter by <b>[date]</b> to accept.</p><p><br></p><p>Sincerely,</p><p>[Name]<br>GeniusBridgeTech</p>`),
  },
  {
    name: 'Project proposal', description: 'Goals, scope, timeline',
    content: doc(`<h1>[Project name]</h1><p><span style="color:#666666">Proposal · ${today()}</span></p><h2>Overview</h2><p><br></p><h2>Goals</h2><ul><li><br></li></ul><h2>Scope</h2><p><br></p><h2>Timeline</h2><table><tbody><tr><th>Milestone</th><th>Date</th><th>Owner</th></tr><tr><td><br></td><td><br></td><td><br></td></tr></tbody></table><h2>Budget</h2><p><br></p>`),
  },
];

export default function Docs() {
  const { id } = useParams();
  if (id) return <DocEditor key={id} id={Number(id)} />;
  return <FileHome kind="doc" templates={TEMPLATES} onImport={importDocFile} onDownload={downloadDoc} askVisibility />;
}
