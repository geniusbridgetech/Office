import React, { useState } from 'react';
import { 
  Target, 
  UserCheck, 
  Briefcase, 
  TrendingUp, 
  Users, 
  CheckCircle2, 
  Clock, 
  ArrowUpRight, 
  Plus, 
  Search, 
  Filter, 
  Phone, 
  Mail, 
  Building2, 
  Award, 
  Sparkles, 
  Calendar, 
  MessageSquare,
  ChevronRight,
  MoreVertical
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import QuickPunchWidget from '../Attendance/QuickPunchWidget';

export default function Home() {
  const toast = useToast();
  const username = localStorage.getItem('username') || localStorage.getItem('savedUsername') || 'Admin';
  const name = localStorage.getItem('name') || username;
  const server = localStorage.getItem('server') || 'GeniusBridgeTech';
  const storedUserType = localStorage.getItem('userType') || localStorage.getItem('user_type');
  let currentUserType = storedUserType ? parseInt(storedUserType, 10) : 1;
  if (isNaN(currentUserType) || !storedUserType) {
    try {
      const udata = JSON.parse(localStorage.getItem('userdata') || '{}');
      if (udata && (udata.type !== undefined || udata.userType !== undefined)) {
        currentUserType = parseInt(udata.type || udata.userType, 10);
      }
    } catch (e) {}
  }
  const isType4 = Number(currentUserType) === 4;
  const canAddLead = currentUserType === 1 || currentUserType === 2 || currentUserType === 3;

  const [searchLeadQuery, setSearchLeadQuery] = useState('');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('ALL');

  // Month Targets Data
  const monthlyTargets = [
    {
      id: 1,
      title: 'Lead Conversion Goal',
      target: '200 Leads',
      achieved: '148 Leads',
      progress: 74,
      color: 'from-purple-600 to-indigo-600',
      textColor: 'text-purple-600 dark:text-purple-400',
      badge: 'On Track',
      badgeBg: 'bg-purple-50 text-purple-600 dark:bg-purple-950/60 dark:text-purple-300',
    },
    {
      id: 2,
      title: 'Monthly Revenue Target',
      target: '₹60.00 Lakhs',
      achieved: '₹48.50 Lakhs',
      progress: 81,
      color: 'from-emerald-500 to-teal-600',
      textColor: 'text-emerald-500',
      badge: '81% Reached',
      badgeBg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300',
    },
    {
      id: 3,
      title: 'Project Releases & Sprints',
      target: '12 Releases',
      achieved: '10 Completed',
      progress: 83,
      color: 'from-blue-500 to-cyan-600',
      textColor: 'text-blue-500',
      badge: 'Ahead of Target',
      badgeBg: 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-300',
    },
    {
      id: 4,
      title: 'Talent Hiring (HR Target)',
      target: '10 Engineers',
      achieved: '7 Onboarded',
      progress: 70,
      color: 'from-pink-500 to-rose-600',
      textColor: 'text-pink-500',
      badge: '3 Remaining',
      badgeBg: 'bg-pink-50 text-pink-600 dark:bg-pink-950/60 dark:text-pink-300',
    },
  ];

  // Live Inbound Leads
  const [leads] = useState([
    {
      id: 1,
      name: 'Rajesh Patel',
      company: 'Apex Logistics Tech',
      service: 'Enterprise Cloud ERP',
      phone: '+91 98251 44321',
      email: 'rajesh@apexlogistics.com',
      budget: '₹8.5 Lakhs',
      status: 'NEW',
      date: 'Today, 04:15 PM',
      priority: 'High',
    },
    {
      id: 2,
      name: 'Amit Sharma',
      company: 'FinPulse Advisory',
      service: 'Trading & AI Analytics Portal',
      phone: '+91 99042 78120',
      email: 'amit@finpulse.in',
      budget: '₹14.0 Lakhs',
      status: 'PROPOSAL_SENT',
      date: 'Today, 01:30 PM',
      priority: 'High',
    },
    {
      id: 3,
      name: 'Pooja Verma',
      company: 'Verma Healthcare Solutions',
      service: 'Patient Management SaaS',
      phone: '+91 97241 12908',
      email: 'pooja@vermahealth.org',
      budget: '₹6.2 Lakhs',
      status: 'CONTACTED',
      date: 'Yesterday',
      priority: 'Medium',
    },
    {
      id: 4,
      name: 'Karan Mehta',
      company: 'Nova Digital Matrix',
      service: 'Mobile App & Custom API',
      phone: '+91 88491 55670',
      email: 'karan@novadigital.co',
      budget: '₹4.8 Lakhs',
      status: 'NEGOTIATION',
      date: 'Yesterday',
      priority: 'Medium',
    },
    {
      id: 5,
      name: 'Vikram Joshi',
      company: 'Joshi Retail Network',
      service: 'Multi-Store Inventory System',
      phone: '+91 94280 66319',
      email: 'vjoshi@retailhub.com',
      budget: '₹9.0 Lakhs',
      status: 'NEW',
      date: 'Sep 03, 2026',
      priority: 'High',
    },
  ]);

  // Managers Directory
  const managers = [
    { id: 1, name: 'Suresh Patel', role: 'VP of Engineering', dept: 'Software Dev', teamSize: '24 Members', activeProjects: 6 },
    { id: 2, name: 'Ananya Roy', role: 'Head of Sales & CRM', dept: 'Sales & Growth', teamSize: '12 Members', activeProjects: 8 },
    { id: 3, name: 'Rohan Deshmukh', role: 'Operations Manager', dept: 'Office & IT Infra', teamSize: '8 Members', activeProjects: 4 },
  ];

  const filteredLeads = leads.filter(l => {
    const matchesSearch = l.name.toLowerCase().includes(searchLeadQuery.toLowerCase()) ||
      l.company.toLowerCase().includes(searchLeadQuery.toLowerCase()) ||
      l.service.toLowerCase().includes(searchLeadQuery.toLowerCase());
    const matchesStatus = selectedStatusFilter === 'ALL' || l.status === selectedStatusFilter;
    return matchesSearch && matchesStatus;
  });

  const getStatusBadge = (status) => {
    switch (status) {
      case 'NEW':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">🟢 New Lead</span>;
      case 'CONTACTED':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/20">📞 Contacted</span>;
      case 'PROPOSAL_SENT':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/20">📄 Proposal Sent</span>;
      case 'NEGOTIATION':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/20">🤝 Negotiation</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">{status}</span>;
    }
  };

  return (
    <div className="flex flex-col gap-5 animate-in fade-in duration-200">
      
      {/* ─── Top Welcome & Quick Actions Banner ────────────────────── */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-purple-900/95 via-indigo-900/90 to-slate-900/95 border border-purple-500/30 p-4 sm:p-6 shadow-xl shadow-purple-950/20 text-white">
        <div className="absolute top-0 right-0 -mt-8 -mr-8 w-48 h-48 bg-gradient-to-br from-pink-500/20 to-purple-500/0 rounded-full blur-2xl pointer-events-none"></div>

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-[10px] font-bold text-purple-200 w-fit">
              <Sparkles size={11} className="text-pink-300" />
              <span>{server} • Office Operations</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">
              Welcome back, <span className="bg-clip-text text-transparent bg-gradient-to-r from-pink-300 via-purple-200 to-indigo-200">{name}</span> 👋
            </h1>
            <p className="text-xs text-slate-300 font-medium">
              Here is your office summary, new client leads, and monthly target achievements.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {canAddLead && (
              <button
                onClick={() => toast.info('New Lead registration window initialized')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-600 hover:to-purple-700 text-white text-xs font-bold shadow-md shadow-purple-500/30 transition-all cursor-pointer"
              >
                <Plus size={14} />
                <span>Add New Lead</span>
              </button>
            )}
            <button
              onClick={() => toast.success('Office metrics refreshed')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold backdrop-blur-md transition-all cursor-pointer"
            >
              <Calendar size={13} />
              <span>{new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' })} Targets</span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── 1-Click Live Progressive Quick Punch Widget ───────────────── */}
      <QuickPunchWidget />

      {/* For User Type 4: Only show top welcome banner & live punch card, hide all other data */}
      {!isType4 && (
        <>
          {/* ─── 4 Core Executive Metric Cards ─────────────────────────── */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        
        {/* Total Leads */}
        <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 shadow-xs flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total Leads</span>
            <div className="w-7 h-7 rounded-lg bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <Target size={15} />
            </div>
          </div>
          <div>
            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono">148</div>
            <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-500 mt-0.5">
              <ArrowUpRight size={11} />
              <span>+24 New this week</span>
            </div>
          </div>
        </div>

        {/* Total Managers */}
        <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 shadow-xs flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total Managers</span>
            <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <UserCheck size={15} />
            </div>
          </div>
          <div>
            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono">8 Active</div>
            <div className="flex items-center gap-1 text-[10px] font-bold text-blue-500 mt-0.5">
              <span>Across 4 Departments</span>
            </div>
          </div>
        </div>

        {/* Total HR & Staff */}
        <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 shadow-xs flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total HR & Staff</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Briefcase size={15} />
            </div>
          </div>
          <div>
            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono">4 HR • 62 Staff</div>
            <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-500 mt-0.5">
              <CheckCircle2 size={11} />
              <span>96% Attendance Today</span>
            </div>
          </div>
        </div>

        {/* Monthly Sales Revenue */}
        <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 shadow-xs flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Month Revenue</span>
            <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <TrendingUp size={15} />
            </div>
          </div>
          <div>
            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono">₹48.5L</div>
            <div className="flex items-center gap-1 text-[10px] font-bold text-amber-500 mt-0.5">
              <span>Goal: ₹60.0L (81%)</span>
            </div>
          </div>
        </div>

      </div>

      {/* ─── Monthly Targets Achievement Cards ──────────────────────── */}
      <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 shadow-xs flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-4 rounded-full bg-gradient-to-b from-purple-600 to-pink-500"></div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Month Targets & Goal Achievements
            </h2>
          </div>
          <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/60 px-2 py-0.5 rounded-md border border-purple-200/80 dark:border-purple-800/80">
            Current Cycle
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {monthlyTargets.map((item) => (
            <div 
              key={item.id} 
              className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{item.title}</span>
                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${item.badgeBg}`}>
                  {item.badge}
                </span>
              </div>

              <div className="flex items-baseline justify-between text-xs">
                <span className="font-mono font-bold text-slate-900 dark:text-white">{item.achieved}</span>
                <span className="text-[10px] font-medium text-slate-400">Target: {item.target}</span>
              </div>

              {/* Progress Bar */}
              <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                <div 
                  className={`h-full rounded-full bg-gradient-to-r ${item.color} transition-all duration-500`}
                  style={{ width: `${item.progress}%` }}
                ></div>
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium">
                <span>Completion</span>
                <span className="font-bold text-slate-700 dark:text-slate-300 font-mono">{item.progress}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ─── New Inbound Leads & Managers Section ──────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        
        {/* Left 2 Cols: Leads Table */}
        <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 shadow-xs flex flex-col gap-3">
          
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-4 rounded-full bg-gradient-to-b from-indigo-600 to-purple-500"></div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Recent Inbound Leads</h2>
              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                {filteredLeads.length} leads
              </span>
            </div>

            {/* Lead Search Input */}
            <div className="relative w-full sm:w-60">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search lead or company..."
                value={searchLeadQuery}
                onChange={(e) => setSearchLeadQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-hidden focus:ring-1 focus:ring-purple-500"
              />
            </div>
          </div>

          {/* Leads Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 uppercase font-semibold text-[10px]">
                  <th className="py-2.5 px-2.5">Client & Company</th>
                  <th className="py-2.5 px-2.5">Required Service</th>
                  <th className="py-2.5 px-2.5">Budget</th>
                  <th className="py-2.5 px-2.5">Status</th>
                  <th className="py-2.5 px-2.5 text-right">Quick Contact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium text-[11px]">
                {filteredLeads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 px-2.5">
                      <div className="font-bold text-slate-900 dark:text-white">{lead.name}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <Building2 size={10} />
                        <span>{lead.company}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 font-medium text-slate-700 dark:text-slate-300">
                      {lead.service}
                    </td>
                    <td className="py-2.5 px-2.5 font-mono font-bold text-slate-900 dark:text-white">
                      {lead.budget}
                    </td>
                    <td className="py-2.5 px-2.5">
                      {getStatusBadge(lead.status)}
                    </td>
                    <td className="py-2.5 px-2.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => toast.info(`Calling ${lead.name} (${lead.phone})`)}
                          className="p-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-500 hover:text-white transition-colors cursor-pointer"
                          title="Call Lead"
                        >
                          <Phone size={12} />
                        </button>
                        <button
                          onClick={() => toast.info(`WhatsApp chat opened for ${lead.phone}`)}
                          className="p-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-500 hover:text-white transition-colors cursor-pointer"
                          title="WhatsApp Lead"
                        >
                          <MessageSquare size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right 1 Col: Managers Directory & HR Summary */}
        <div className="rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 shadow-xs flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-4 rounded-full bg-gradient-to-b from-blue-600 to-cyan-500"></div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Active Department Managers</h2>
            </div>
            <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400">3 Heads</span>
          </div>

          <div className="space-y-2">
            {managers.map((m) => (
              <div 
                key={m.id} 
                className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold text-[10px]">
                    {m.name.charAt(0)}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{m.name}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">{m.role}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-bold text-purple-600 dark:text-purple-400">{m.teamSize}</div>
                  <div className="text-[9px] text-slate-400">{m.activeProjects} projects</div>
                </div>
              </div>
            ))}
          </div>

          {/* Quick HR Snapshot */}
          <div className="mt-2 p-3 rounded-xl bg-purple-50/70 dark:bg-purple-950/40 border border-purple-200/60 dark:border-purple-800/60 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Briefcase size={15} className="text-purple-600 dark:text-purple-400" />
              <div>
                <div className="text-xs font-bold text-purple-900 dark:text-purple-200">HR Department</div>
                <div className="text-[10px] text-purple-700 dark:text-purple-400">4 HR Executives • 62 Staff</div>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-600 text-white">
              Healthy
            </span>
          </div>

        </div>

      </div>
        </>
      )}

    </div>
  );
}
