'use client';

import React from 'react';
import { Plus, Trash2, Save, Star, ChevronDown, User, Briefcase, GraduationCap, FolderGit2, Award, Link2, Target, ShieldCheck, Copy } from 'lucide-react';
import { useStore } from '../Store';
import { Badge, Button, Card, Field, Input, Select, TagInput, Textarea, Toggle, SectionHead, Callout, Meter } from '../ui';
import { EMPTY_PROFILE, type ProfileData, type Profile } from '@/lib/types';

type SectionKey = 'identity' | 'story' | 'experience' | 'education' | 'projects' | 'extras' | 'targets' | 'compliance';

const SECTIONS: { key: SectionKey; label: string; icon: React.ElementType }[] = [
  { key: 'identity', label: 'Identity & contact', icon: User },
  { key: 'story', label: 'Summary & skills', icon: Star },
  { key: 'experience', label: 'Work experience', icon: Briefcase },
  { key: 'education', label: 'Education', icon: GraduationCap },
  { key: 'projects', label: 'Projects', icon: FolderGit2 },
  { key: 'extras', label: 'Certifications & links', icon: Award },
  { key: 'targets', label: 'Job targets', icon: Target },
  { key: 'compliance', label: 'Application answers', icon: ShieldCheck },
];

export function ProfileTab() {
  const { data, refresh, toast } = useStore();
  const [profileId, setProfileId] = React.useState<string>('');
  const [label, setLabel] = React.useState('');
  const [d, setD] = React.useState<ProfileData>(EMPTY_PROFILE);
  const [saving, setSaving] = React.useState(false);
  const [open, setOpen] = React.useState<SectionKey>('identity');
  const [dirty, setDirty] = React.useState(false);

  const profiles = data?.profiles ?? [];

  React.useEffect(() => {
    if (!data) return;
    const active = data.activeProfile ?? profiles[0];
    if (active && active.id !== profileId) {
      setProfileId(active.id);
      setLabel(active.label);
      setD({ ...EMPTY_PROFILE, ...active.data });
      setDirty(false);
    }
    if (!active && profiles.length === 0 && !profileId) {
      setProfileId('');
      setLabel('My profile');
      setD(EMPTY_PROFILE);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const set = <K extends keyof ProfileData>(key: K, value: ProfileData[K]) => {
    setD((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const save = async (activate = false) => {
    setSaving(true);
    try {
      const body = { label: label || d.fullName || 'My profile', data: d, isActive: activate || undefined };
      const res = profileId
        ? await fetch(`/api/profiles/${profileId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        : await fetch('/api/profiles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Save failed');
      setProfileId(json.profile.id);
      setDirty(false);
      await refresh();
      toast('Profile saved');
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const switchProfile = (p: Profile) => {
    setProfileId(p.id);
    setLabel(p.label);
    setD({ ...EMPTY_PROFILE, ...p.data });
    setDirty(false);
  };

  const newProfile = () => {
    setProfileId('');
    setLabel('New preset');
    setD(EMPTY_PROFILE);
    setDirty(true);
    setOpen('identity');
  };

  const duplicate = () => {
    setProfileId('');
    setLabel(`${label} (copy)`);
    setDirty(true);
    toast('Duplicated — save to create the new preset');
  };

  const remove = async () => {
    if (!profileId) return;
    if (!confirm(`Delete the preset “${label}”? Applications already created keep their CVs.`)) return;
    await fetch(`/api/profiles/${profileId}`, { method: 'DELETE' });
    setProfileId('');
    await refresh();
    toast('Preset deleted');
  };

  const completeness = React.useMemo(() => {
    const checks = [d.fullName, d.email, d.phone, d.headline, d.summary, d.skills.length, d.experience.length, d.education.length, d.targetRoles.length, d.city, d.workAuthorization, d.links.length];
    return Math.round((checks.filter(Boolean).length / checks.length) * 100);
  }, [d]);

  return (
    <div className="space-y-4">
      <SectionHead
        title="Candidate profiles"
        subtitle="Everything Jober knows about you. Save several presets — for example one for backend roles and one for automation roles — and switch the active one any time."
        action={
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={newProfile}>New preset</Button>
            {profileId && <Button size="sm" icon={<Copy className="h-3.5 w-3.5" />} onClick={duplicate}>Duplicate</Button>}
            <Button size="sm" variant="gold" icon={<Save className="h-3.5 w-3.5" />} loading={saving} onClick={() => void save(true)}>
              {dirty ? 'Save & activate' : 'Save'}
            </Button>
          </div>
        }
      />

      {profiles.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {profiles.map((p) => (
            <button
              key={p.id}
              onClick={() => switchProfile(p)}
              className={`chip px-3 py-1.5 text-[12.5px] ${p.id === profileId ? 'border-gold-400 bg-gold-100 text-gold-900' : 'border-ink-200 bg-white text-ink-600 hover:border-gold-300'}`}
            >
              {p.isActive && <Star className="h-3 w-3 fill-current" />}
              {p.label}
            </button>
          ))}
        </div>
      )}

      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Preset name" className="min-w-[200px] flex-1"><Input value={label} onChange={(e) => { setLabel(e.target.value); setDirty(true); }} placeholder="e.g. Backend roles — Europe" /></Field>
          <div className="min-w-[160px]">
            <p className="label">Profile completeness</p>
            <div className="flex items-center gap-2">
              <Meter value={completeness} />
              <span className="text-[12.5px] font-semibold tabular-nums text-ink-700">{completeness}%</span>
            </div>
          </div>
          {profileId && <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => void remove()}>Delete</Button>}
        </div>
        {completeness < 70 && (
          <div className="mt-3">
            <Callout tone="gold">Matching, CV tailoring and form filling all get sharper as this fills up. The critical fields are name, email, phone, skills, at least one work experience and your target roles.</Callout>
          </div>
        )}
      </Card>

      <div className="space-y-2">
        {SECTIONS.map(({ key, label: sLabel, icon: Icon }) => {
          const isOpen = open === key;
          return (
            <Card key={key} className="overflow-hidden">
              <button onClick={() => setOpen(isOpen ? ('' as SectionKey) : key)} className="flex w-full items-center gap-2.5 px-4 py-3 text-left">
                <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${isOpen ? 'bg-gold-100 text-gold-700' : 'bg-ink-50 text-ink-400'}`}><Icon className="h-3.5 w-3.5" /></span>
                <span className="flex-1 text-[13.5px] font-medium text-ink-800">{sLabel}</span>
                <ChevronDown className={`h-4 w-4 text-ink-400 transition ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="border-t border-ink-200/70 px-4 py-4">
                  {key === 'identity' && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Full name" required><Input value={d.fullName} onChange={(e) => set('fullName', e.target.value)} placeholder="Ayesha Rahman" /></Field>
                      <Field label="Professional headline"><Input value={d.headline} onChange={(e) => set('headline', e.target.value)} placeholder="Full-Stack Engineer · TypeScript, Node.js" /></Field>
                      <Field label="Email" required><Input type="email" value={d.email} onChange={(e) => set('email', e.target.value)} /></Field>
                      <Field label="Phone (with country code)"><Input value={d.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+92 300 1234567" /></Field>
                      <Field label="City"><Input value={d.city} onChange={(e) => set('city', e.target.value)} /></Field>
                      <Field label="Country"><Input value={d.country} onChange={(e) => set('country', e.target.value)} /></Field>
                      <Field label="Street address"><Input value={d.address} onChange={(e) => set('address', e.target.value)} /></Field>
                      <Field label="Postal code"><Input value={d.postalCode} onChange={(e) => set('postalCode', e.target.value)} /></Field>
                      <Field label="Nationality"><Input value={d.nationality} onChange={(e) => set('nationality', e.target.value)} /></Field>
                      <Field label="Date of birth" hint="Only used if a form asks for it."><Input type="date" value={d.dateOfBirth} onChange={(e) => set('dateOfBirth', e.target.value)} /></Field>
                    </div>
                  )}

                  {key === 'story' && (
                    <div className="space-y-3">
                      <Field label="Professional summary" hint="3–4 sentences. Jober rewrites this per job."><Textarea rows={4} value={d.summary} onChange={(e) => set('summary', e.target.value)} /></Field>
                      <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
                        <Field label="Years of experience"><Input type="number" min={0} max={60} value={d.yearsExperience} onChange={(e) => set('yearsExperience', Number(e.target.value))} /></Field>
                        <Field label="Tone of voice for CV & letters"><Input value={d.toneOfVoice} onChange={(e) => set('toneOfVoice', e.target.value)} placeholder="professional, concise, confident" /></Field>
                      </div>
                      <Field label="Hard skills" hint="These drive keyword matching and the ATS skills line."><TagInput value={d.skills} onChange={(v) => set('skills', v)} placeholder="TypeScript, PostgreSQL, AWS…" /></Field>
                      <Field label="Soft skills"><TagInput value={d.softSkills} onChange={(v) => set('softSkills', v)} /></Field>
                      <div>
                        <p className="label">Languages</p>
                        <div className="space-y-1.5">
                          {d.languages.map((l, i) => (
                            <div key={i} className="flex gap-1.5">
                              <Input value={l.name} onChange={(e) => set('languages', d.languages.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="English" className="flex-1" />
                              <Select value={l.level} onChange={(e) => set('languages', d.languages.map((x, j) => (j === i ? { ...x, level: e.target.value } : x)))} className="w-40">
                                {['Native', 'Fluent', 'Professional', 'Intermediate', 'Basic'].map((v) => <option key={v}>{v}</option>)}
                              </Select>
                              <Button size="sm" variant="ghost" onClick={() => set('languages', d.languages.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button>
                            </div>
                          ))}
                          <Button size="sm" variant="quiet" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => set('languages', [...d.languages, { name: '', level: 'Professional' }])}>Add language</Button>
                        </div>
                      </div>
                    </div>
                  )}

                  {key === 'experience' && (
                    <div className="space-y-3">
                      {d.experience.map((e, i) => (
                        <div key={i} className="rounded-xl border border-ink-200/70 bg-ink-50/40 p-3">
                          <div className="mb-2 flex items-center justify-between">
                            <Badge tone="gold">Role {i + 1}</Badge>
                            <Button size="sm" variant="ghost" onClick={() => set('experience', d.experience.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button>
                          </div>
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            <Field label="Job title"><Input value={e.title} onChange={(ev) => set('experience', d.experience.map((x, j) => (j === i ? { ...x, title: ev.target.value } : x)))} /></Field>
                            <Field label="Company"><Input value={e.company} onChange={(ev) => set('experience', d.experience.map((x, j) => (j === i ? { ...x, company: ev.target.value } : x)))} /></Field>
                            <Field label="Location"><Input value={e.location ?? ''} onChange={(ev) => set('experience', d.experience.map((x, j) => (j === i ? { ...x, location: ev.target.value } : x)))} /></Field>
                            <div className="grid grid-cols-2 gap-2">
                              <Field label="Start"><Input value={e.start ?? ''} onChange={(ev) => set('experience', d.experience.map((x, j) => (j === i ? { ...x, start: ev.target.value } : x)))} placeholder="2022-03" /></Field>
                              <Field label="End"><Input value={e.end ?? ''} disabled={e.current} onChange={(ev) => set('experience', d.experience.map((x, j) => (j === i ? { ...x, end: ev.target.value } : x)))} placeholder="2024-06" /></Field>
                            </div>
                          </div>
                          <div className="mt-2"><Toggle checked={Boolean(e.current)} onChange={(v) => set('experience', d.experience.map((x, j) => (j === i ? { ...x, current: v } : x)))} label="I currently work here" /></div>
                          <Field label="Achievements" hint="One per line. Include numbers — they raise your CV score." className="mt-2.5">
                            <Textarea rows={4} value={(e.bullets ?? []).join('\n')} onChange={(ev) => set('experience', d.experience.map((x, j) => (j === i ? { ...x, bullets: ev.target.value.split('\n').filter(Boolean) } : x)))} placeholder={'Led rebuild of dashboard, cutting p95 load 4.1s → 1.2s for 18,000 users\nMentored 3 engineers and raised test coverage 21% → 78%'} />
                          </Field>
                          <Field label="Tech used" className="mt-2.5"><TagInput value={e.tech ?? []} onChange={(v) => set('experience', d.experience.map((x, j) => (j === i ? { ...x, tech: v } : x)))} /></Field>
                        </div>
                      ))}
                      <Button variant="quiet" icon={<Plus className="h-4 w-4" />} onClick={() => set('experience', [...d.experience, { company: '', title: '', bullets: [], current: false }])}>Add role</Button>
                    </div>
                  )}

                  {key === 'education' && (
                    <div className="space-y-3">
                      {d.education.map((e, i) => (
                        <div key={i} className="rounded-xl border border-ink-200/70 bg-ink-50/40 p-3">
                          <div className="mb-2 flex justify-between"><Badge tone="gold">Entry {i + 1}</Badge><Button size="sm" variant="ghost" onClick={() => set('education', d.education.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button></div>
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            <Field label="School / university"><Input value={e.school} onChange={(ev) => set('education', d.education.map((x, j) => (j === i ? { ...x, school: ev.target.value } : x)))} /></Field>
                            <Field label="Degree"><Input value={e.degree} onChange={(ev) => set('education', d.education.map((x, j) => (j === i ? { ...x, degree: ev.target.value } : x)))} placeholder="BS" /></Field>
                            <Field label="Field of study"><Input value={e.field ?? ''} onChange={(ev) => set('education', d.education.map((x, j) => (j === i ? { ...x, field: ev.target.value } : x)))} placeholder="Computer Science" /></Field>
                            <Field label="Grade / GPA"><Input value={e.grade ?? ''} onChange={(ev) => set('education', d.education.map((x, j) => (j === i ? { ...x, grade: ev.target.value } : x)))} /></Field>
                            <Field label="Start year"><Input value={e.start ?? ''} onChange={(ev) => set('education', d.education.map((x, j) => (j === i ? { ...x, start: ev.target.value } : x)))} /></Field>
                            <Field label="End year"><Input value={e.end ?? ''} onChange={(ev) => set('education', d.education.map((x, j) => (j === i ? { ...x, end: ev.target.value } : x)))} /></Field>
                          </div>
                        </div>
                      ))}
                      <Button variant="quiet" icon={<Plus className="h-4 w-4" />} onClick={() => set('education', [...d.education, { school: '', degree: '' }])}>Add education</Button>
                    </div>
                  )}

                  {key === 'projects' && (
                    <div className="space-y-3">
                      {d.projects.map((p, i) => (
                        <div key={i} className="rounded-xl border border-ink-200/70 bg-ink-50/40 p-3">
                          <div className="mb-2 flex justify-between"><Badge tone="gold">Project {i + 1}</Badge><Button size="sm" variant="ghost" onClick={() => set('projects', d.projects.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button></div>
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            <Field label="Name"><Input value={p.name} onChange={(e) => set('projects', d.projects.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></Field>
                            <Field label="Your role"><Input value={p.role ?? ''} onChange={(e) => set('projects', d.projects.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} /></Field>
                          </div>
                          <Field label="Description" className="mt-2.5"><Textarea rows={2} value={p.description} onChange={(e) => set('projects', d.projects.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} /></Field>
                          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                            <Field label="URL"><Input value={p.url ?? ''} onChange={(e) => set('projects', d.projects.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} /></Field>
                            <Field label="Stack"><TagInput value={p.tech ?? []} onChange={(v) => set('projects', d.projects.map((x, j) => (j === i ? { ...x, tech: v } : x)))} /></Field>
                          </div>
                        </div>
                      ))}
                      <Button variant="quiet" icon={<Plus className="h-4 w-4" />} onClick={() => set('projects', [...d.projects, { name: '', description: '' }])}>Add project</Button>
                    </div>
                  )}

                  {key === 'extras' && (
                    <div className="space-y-4">
                      <div>
                        <p className="label">Certifications</p>
                        <div className="space-y-1.5">
                          {d.certifications.map((c, i) => (
                            <div key={i} className="flex flex-wrap gap-1.5">
                              <Input value={c.name} onChange={(e) => set('certifications', d.certifications.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="AWS Solutions Architect" className="min-w-[180px] flex-1" />
                              <Input value={c.issuer} onChange={(e) => set('certifications', d.certifications.map((x, j) => (j === i ? { ...x, issuer: e.target.value } : x)))} placeholder="Issuer" className="w-40" />
                              <Input value={c.year} onChange={(e) => set('certifications', d.certifications.map((x, j) => (j === i ? { ...x, year: e.target.value } : x)))} placeholder="2024" className="w-24" />
                              <Button size="sm" variant="ghost" onClick={() => set('certifications', d.certifications.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button>
                            </div>
                          ))}
                          <Button size="sm" variant="quiet" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => set('certifications', [...d.certifications, { name: '', issuer: '', year: '' }])}>Add certification</Button>
                        </div>
                      </div>
                      <div>
                        <p className="label">Links</p>
                        <div className="space-y-1.5">
                          {d.links.map((l, i) => (
                            <div key={i} className="flex gap-1.5">
                              <Input value={l.label} onChange={(e) => set('links', d.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder="LinkedIn" className="w-36" />
                              <Input value={l.url} onChange={(e) => set('links', d.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} placeholder="https://linkedin.com/in/…" className="flex-1" />
                              <Button size="sm" variant="ghost" onClick={() => set('links', d.links.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button>
                            </div>
                          ))}
                          <Button size="sm" variant="quiet" icon={<Link2 className="h-3.5 w-3.5" />} onClick={() => set('links', [...d.links, { label: '', url: '' }])}>Add link</Button>
                        </div>
                      </div>
                      <Field label="Awards" hint="One per line."><Textarea rows={2} value={d.awards.join('\n')} onChange={(e) => set('awards', e.target.value.split('\n').filter(Boolean))} /></Field>
                    </div>
                  )}

                  {key === 'targets' && (
                    <div className="space-y-3">
                      <Field label="Target roles" hint="Used as the search query when you don't specify keywords." required><TagInput value={d.targetRoles} onChange={(v) => set('targetRoles', v)} placeholder="Senior Backend Engineer, AI Automation Engineer…" /></Field>
                      <Field label="Target industries"><TagInput value={d.targetIndustries} onChange={(v) => set('targetIndustries', v)} /></Field>
                      <Field label="Preferred locations"><TagInput value={d.preferredLocations} onChange={(v) => set('preferredLocations', v)} placeholder="Remote, Lahore, Berlin…" /></Field>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Work arrangement"><Select value={d.remotePreference} onChange={(e) => set('remotePreference', e.target.value as ProfileData['remotePreference'])}><option value="any">Any</option><option value="remote">Remote only</option><option value="hybrid">Hybrid</option><option value="onsite">On-site</option></Select></Field>
                        <Field label="Employment types"><TagInput value={d.employmentTypes} onChange={(v) => set('employmentTypes', v)} placeholder="Full-time, Contract…" /></Field>
                        <Field label="Salary expectation"><Input value={d.salaryExpectation} onChange={(e) => set('salaryExpectation', e.target.value)} placeholder="70000" /></Field>
                        <Field label="Currency"><Select value={d.salaryCurrency} onChange={(e) => set('salaryCurrency', e.target.value)}>{['USD', 'EUR', 'GBP', 'PKR', 'AED', 'CAD', 'AUD', 'INR'].map((c) => <option key={c}>{c}</option>)}</Select></Field>
                        <Field label="Notice period"><Input value={d.noticePeriod} onChange={(e) => set('noticePeriod', e.target.value)} placeholder="30 days" /></Field>
                        <Field label="Available from"><Input type="date" value={d.availabilityDate} onChange={(e) => set('availabilityDate', e.target.value)} /></Field>
                      </div>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <Toggle checked={d.willingToRelocate} onChange={(v) => set('willingToRelocate', v)} label="Willing to relocate" />
                        <Toggle checked={d.requiresSponsorship} onChange={(v) => set('requiresSponsorship', v)} label="I need visa sponsorship" hint="Jober flags postings that don't mention sponsorship." />
                      </div>
                    </div>
                  )}

                  {key === 'compliance' && (
                    <div className="space-y-3">
                      <Callout tone="ink">These are the standard EEO / eligibility questions almost every ATS asks. Filling them here means the autofill can answer them without guessing.</Callout>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Work authorisation" hint="e.g. “Pakistani citizen; needs sponsorship for EU roles”"><Input value={d.workAuthorization} onChange={(e) => set('workAuthorization', e.target.value)} /></Field>
                        <Field label="Gender"><Select value={d.gender} onChange={(e) => set('gender', e.target.value)}><option value="">Prefer not to say</option><option>Female</option><option>Male</option><option>Non-binary</option></Select></Field>
                        <Field label="Pronouns"><Input value={d.pronouns} onChange={(e) => set('pronouns', e.target.value)} placeholder="she/her" /></Field>
                        <Field label="Veteran status"><Select value={d.veteranStatus} onChange={(e) => set('veteranStatus', e.target.value)}><option value="">Prefer not to say</option><option>Not a veteran</option><option>Veteran</option></Select></Field>
                        <Field label="Disability status"><Select value={d.disabilityStatus} onChange={(e) => set('disabilityStatus', e.target.value)}><option value="">Prefer not to say</option><option>No disability</option><option>Yes, I have a disability</option></Select></Field>
                        <Field label="Race / ethnicity"><Input value={d.raceEthnicity} onChange={(e) => set('raceEthnicity', e.target.value)} placeholder="Prefer not to say" /></Field>
                        <Field label="Driving licence"><Input value={d.drivingLicence} onChange={(e) => set('drivingLicence', e.target.value)} /></Field>
                        <Field label="Willingness to travel"><Input value={d.travelWillingness} onChange={(e) => set('travelWillingness', e.target.value)} placeholder="Up to 20%" /></Field>
                      </div>
                      <div>
                        <p className="label">Your own recurring answers</p>
                        <div className="space-y-1.5">
                          {d.customAnswers.map((c, i) => (
                            <div key={i} className="rounded-xl border border-ink-200/70 p-2.5">
                              <div className="flex gap-1.5">
                                <Input value={c.question} onChange={(e) => set('customAnswers', d.customAnswers.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} placeholder="Question the form asks" className="flex-1" />
                                <Button size="sm" variant="ghost" onClick={() => set('customAnswers', d.customAnswers.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button>
                              </div>
                              <Textarea rows={2} value={c.answer} onChange={(e) => set('customAnswers', d.customAnswers.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))} placeholder="Your answer" className="mt-1.5" />
                            </div>
                          ))}
                          <Button size="sm" variant="quiet" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => set('customAnswers', [...d.customAnswers, { question: '', answer: '' }])}>Add answer</Button>
                        </div>
                      </div>
                      <Field label="Anything else Jober should know"><Textarea rows={3} value={d.extraNotes} onChange={(e) => set('extraNotes', e.target.value)} placeholder="Prefers async teams, open to 4-hour EU overlap…" /></Field>
                    </div>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <div className="sticky bottom-3 flex justify-end">
        <Button variant="gold" size="lg" icon={<Save className="h-4 w-4" />} loading={saving} onClick={() => void save(true)}>
          {dirty ? 'Save & activate profile' : 'Save profile'}
        </Button>
      </div>
    </div>
  );
}
