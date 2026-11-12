import React from 'react';
import { useParams } from 'react-router-dom';
import { FileHome } from '../officeCommon';
import SheetEditor from './SheetEditor';
import { importSheetFile, downloadSheet } from './sheetFiles';

const H = { b: 1, bg: '#4a154b', c: '#ffffff' };
const sheetOf = (name, rows, colW = {}, extra = {}) => {
  const cells = {};
  rows.forEach((row, r) => row.forEach((v, c) => {
    if (v == null || v === '') return;
    const k = `${String.fromCharCode(65 + c)}${r + 1}`;
    cells[k] = typeof v === 'object' ? v : { v: String(v) };
  }));
  return { sheets: [{ id: 's1', name, cells, colW, rowH: {}, frozen: { r: 1, c: 0 }, ...extra }], active: 's1' };
};
const hd = (v) => ({ v, s: H });
const money = (v) => ({ v: String(v), s: { fmt: 'currency' } });
const f = (v, s) => ({ v, s });

const TEMPLATES = [
  {
    name: 'Monthly budget', description: 'Planned vs actual',
    content: sheetOf('Budget', [
      [hd('Category'), hd('Planned'), hd('Actual'), hd('Difference')],
      ['Salaries', money(250000), money(248500), f('=B2-C2', { fmt: 'currency' })],
      ['Office rent', money(60000), money(60000), f('=B3-C3', { fmt: 'currency' })],
      ['Software', money(15000), money(17250), f('=B4-C4', { fmt: 'currency' })],
      ['Marketing', money(40000), money(31800), f('=B5-C5', { fmt: 'currency' })],
      ['Travel', money(12000), money(9400), f('=B6-C6', { fmt: 'currency' })],
      [f('Total', { b: 1 }), f('=SUM(B2:B6)', { b: 1, fmt: 'currency', bd: { t: 1 } }), f('=SUM(C2:C6)', { b: 1, fmt: 'currency', bd: { t: 1 } }), f('=B7-C7', { b: 1, fmt: 'currency', bd: { t: 1 } })],
    ], { 0: 160, 1: 120, 2: 120, 3: 120 }),
  },
  {
    name: 'Candidate tracker', description: 'Pipeline at a glance',
    content: sheetOf('Candidates', [
      [hd('Candidate'), hd('Role'), hd('Stage'), hd('Recruiter'), hd('Added'), hd('Days in stage'), hd('Notes')],
      ['', '', 'Sales', '', '', f('=IF(E2="","",TODAY()-E2)', {}), ''],
      [], [], [],
      [f('Count by stage', { b: 1 })],
      ['Sales', f('=COUNTIF(C:C,A7)', {})], ['Compliance', f('=COUNTIF(C:C,A8)', {})], ['Resume', f('=COUNTIF(C:C,A9)', {})],
      ['Marketing', f('=COUNTIF(C:C,A10)', {})], ['Placement', f('=COUNTIF(C:C,A11)', {})],
    ], { 0: 170, 1: 160, 2: 110, 3: 130, 4: 100, 5: 110, 6: 260 }),
  },
  {
    name: 'To-do list', description: 'Tasks, owners, due dates',
    content: sheetOf('Tasks', [
      [hd('✓'), hd('Task'), hd('Owner'), hd('Due'), hd('Status')],
      ['', 'Write the first task', '', '', 'Not started'],
      [], [], [], [], [],
      ['', f('Done', { b: 1 }), '', '', f('=COUNTIF(E2:E7,"Done")&" of "&COUNTA(B2:B7)', { b: 1 })],
    ], { 0: 36, 1: 280, 2: 140, 3: 110, 4: 130 }),
  },
  {
    name: 'Attendance', description: 'Days present per person',
    content: sheetOf('Attendance', [
      [hd('Name'), ...Array.from({ length: 5 }, (_, i) => hd(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'][i])), hd('Present')],
      ['', '', '', '', '', '', f('=COUNTIF(B2:F2,"P")', {})],
      ['', '', '', '', '', '', f('=COUNTIF(B3:F3,"P")', {})],
      ['', '', '', '', '', '', f('=COUNTIF(B4:F4,"P")', {})],
    ], { 0: 170, 6: 90 }),
  },
];

export default function Sheets() {
  const { id } = useParams();
  if (id) return <SheetEditor key={id} id={Number(id)} />;
  return <FileHome kind="sheet" templates={TEMPLATES} onImport={importSheetFile} onDownload={(file, fmt) => downloadSheet(file, fmt)} />;
}
