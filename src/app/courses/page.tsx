'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  GraduationCap,
  ImagePlus,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Tabs } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch, uploadFileToR2 } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface CourseSummary {
  id: string;
  title: string;
  description: string;
  category: string;
  level: string;
  coverUrl: string;
  fee: number;
  currency: string;
  lessonsCount: number;
  enrollmentsCount: number;
  isEnrolled: boolean;
  isInstructor: boolean;
  instructor?: {
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified?: boolean;
  };
}

const COURSE_CATEGORIES = [
  'All',
  'Technology',
  'Business',
  'Design',
  'Marketing',
  'Finance',
  'Content Creation',
  'Languages',
];

export default function CoursesDirectoryPage() {
  const router = useRouter();
  const { user, bootstrap } = useApp();
  const { success, error } = useToast();
  const currency = bootstrap?.config?.defaultCurrency || 'NGN';

  const [tab, setTab] = useState<'discover' | 'enrolled' | 'teaching'>('discover');
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [courseCategory, setCourseCategory] = useState('Technology');
  const [level, setLevel] = useState<'beginner' | 'intermediate' | 'advanced' | 'all_levels'>('all_levels');
  const [fee, setFee] = useState('0');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [syllabus, setSyllabus] = useState<Array<{ title: string; summary: string }>>([
    { title: '', summary: '' },
  ]);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ tab });
      if (category !== 'All') qs.set('category', category);
      if (query.trim()) qs.set('q', query.trim());
      const res = await apiFetch<CourseSummary[]>(`/courses?${qs.toString()}`);
      setCourses(Array.isArray(res) ? res : []);
    } catch {
      setCourses([]);
    } finally {
      setLoading(false);
    }
  }, [tab, category, query]);

  useEffect(() => {
    const timer = setTimeout(() => void loadCourses(), 150);
    return () => clearTimeout(timer);
  }, [loadCourses]);

  async function handleUploadCover(file: File) {
    setUploadingCover(true);
    try {
      const up = await uploadFileToR2(file, 'covers', 'user_cover');
      setCoverUrl(up.publicUrl);
      success('Course cover uploaded');
    } catch (err) {
      error('Upload failed', err instanceof Error ? err.message : undefined);
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push('/auth/login');
      return;
    }
    setSubmitting(true);
    try {
      const cleanSyllabus = syllabus
        .map((s) => ({ title: s.title.trim(), summary: s.summary.trim() }))
        .filter((s) => s.title.length > 0);
      const created = await apiFetch<{ id: string }>('/courses', {
        method: 'POST',
        json: {
          title: title.trim(),
          category: courseCategory,
          level,
          fee: Math.max(0, Number(fee || 0)),
          description: description.trim(),
          coverUrl: coverUrl || undefined,
          syllabus: cleanSyllabus,
        },
      });
      success('Course published');
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setFee('0');
      setCoverUrl('');
      setSyllabus([{ title: '', summary: '' }]);
      router.push(`/courses/${created.id}`);
    } catch (err) {
      error('Could not publish course', err instanceof Error ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/explore"
                className="p-1.5 -ml-1.5 rounded-full text-lab-pr hover:bg-fill-tr shrink-0"
                aria-label="Back to explore"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-title-3 font-bold text-lab-pr truncate">Courses</h1>
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                if (!user) {
                  router.push('/auth/login');
                  return;
                }
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              <span>Teach</span>
            </Button>
          </div>

          <div className="px-4 pb-3">
            <div className="relative rounded-full border border-bord-card/80 bg-bg-pr focus-within:border-brand-900/60 transition-colors">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-lab-sc" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search courses & workshops..."
                className="w-full h-10 rounded-full bg-transparent pl-10 pr-4 text-par-n text-lab-pr placeholder:text-lab-tr outline-hidden"
              />
            </div>
          </div>

          <Tabs
            value={tab}
            onChange={(k) => setTab(k as 'discover' | 'enrolled' | 'teaching')}
            tabs={[
              { key: 'discover', label: 'Discover' },
              { key: 'enrolled', label: 'Enrolled' },
              { key: 'teaching', label: 'Teaching' },
            ]}
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto hidden-scroll px-4 py-3 border-b border-bord-tr">
          {COURSE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-cap-l font-semibold transition-colors cursor-pointer ${
                category === cat
                  ? 'bg-lab-pr2 text-bg-pr'
                  : 'bg-fill-qt text-lab-pr2 hover:bg-fill-tr'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="p-4 space-y-4">
          {loading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2].map((n) => (
                <div key={n} className="h-52 rounded-2xl bg-fill-qt" />
              ))}
            </div>
          ) : courses.length === 0 ? (
            <EmptyState
              icon={GraduationCap}
              title={
                tab === 'enrolled'
                  ? 'You have not enrolled in any courses yet'
                  : tab === 'teaching'
                    ? 'You have not published a course yet'
                    : 'No courses available yet'
              }
              description="Share structured skills, bootcamps, or workshops with learners on Grovia."
              action={
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    if (!user) {
                      router.push('/auth/login');
                      return;
                    }
                    setCreateOpen(true);
                  }}
                >
                  Create Course
                </Button>
              }
            />
          ) : (
            courses.map((c) => (
              <Link
                key={c.id}
                href={`/courses/${c.id}`}
                className="block rounded-2xl border border-bord-pr bg-bg-pr overflow-hidden hover:border-bord-card transition-colors group"
              >
                <div className="relative h-36 bg-fill-qt overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveMediaUrl(c.coverUrl) || '/assets/covers/default-cover.png'}
                    alt={c.title}
                    className="w-full h-full object-cover group-hover:scale-[1.01] transition-transform"
                  />
                  <div className="absolute top-3 right-3">
                    <Badge variant={c.fee > 0 ? 'brand' : 'success'}>
                      {c.fee > 0 ? `${c.currency} ${c.fee.toLocaleString()}` : 'Free'}
                    </Badge>
                  </div>
                </div>
                <div className="p-4 space-y-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Badge variant="outline">{c.category}</Badge>
                    <Badge variant="default" className="capitalize">
                      {c.level.replace('_', ' ')}
                    </Badge>
                    {c.isEnrolled && <Badge variant="success">Enrolled</Badge>}
                  </div>
                  <h2 className="text-par-l font-bold text-lab-pr group-hover:underline">
                    {c.title}
                  </h2>
                  <p className="text-par-s text-lab-sc line-clamp-2">{c.description}</p>
                  <div className="flex items-center justify-between gap-2 pt-2 text-cap-s text-lab-sc">
                    {c.instructor ? (
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar src={c.instructor.avatar} alt={c.instructor.username} size="xs" />
                        <span className="truncate font-medium text-lab-pr2">
                          {c.instructor.firstName} {c.instructor.lastName}
                        </span>
                      </div>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="inline-flex items-center gap-1">
                        <BookOpen className="h-3.5 w-3.5" /> {c.lessonsCount} modules
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" /> {c.enrollmentsCount}
                      </span>
                    </div>
                  </div>
                </div>
              </Link>
            ))
          )}
        </div>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Publish a Course" maxWidthClass="max-w-xl">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <input
              ref={coverInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadCover(file);
              }}
            />
            <button
              type="button"
              disabled={uploadingCover}
              onClick={() => coverInputRef.current?.click()}
              className="w-full h-24 rounded-xl border border-dashed border-bord-pr bg-fill-qt/50 hover:bg-fill-qt flex flex-col items-center justify-center gap-1 text-cap-l text-lab-sc cursor-pointer overflow-hidden"
            >
              {coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={resolveMediaUrl(coverUrl) || coverUrl} alt="Cover" className="w-full h-full object-cover" />
              ) : (
                <>
                  <ImagePlus className="h-5 w-5" />
                  <span>{uploadingCover ? 'Uploading...' : 'Upload course banner'}</span>
                </>
              )}
            </button>
          </div>

          <Input
            label="Course title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Modern Product Design Fundamentals"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select label="Category" value={courseCategory} onChange={(e) => setCourseCategory(e.target.value)}>
              {COURSE_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Select
              label="Level"
              value={level}
              onChange={(e) => setLevel(e.target.value as 'beginner' | 'intermediate' | 'advanced' | 'all_levels')}
            >
              <option value="all_levels">All levels</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </Select>
            <Input
              label={`Fee (${currency})`}
              type="number"
              min="0"
              value={fee}
              onChange={(e) => setFee(e.target.value)}
              placeholder="0 for free"
            />
          </div>
          <Textarea
            label="Course description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What will students learn?"
            required
          />

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-cap-l font-semibold text-lab-pr">Syllabus modules</span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setSyllabus((prev) => [...prev, { title: '', summary: '' }])}
              >
                <Plus className="h-3.5 w-3.5" /> Add module
              </Button>
            </div>
            {syllabus.map((mod, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={mod.title}
                  onChange={(e) =>
                    setSyllabus((prev) =>
                      prev.map((m, i) => (i === idx ? { ...m, title: e.target.value } : m))
                    )
                  }
                  placeholder={`Module ${idx + 1} title`}
                  className="flex-1 h-10 rounded-xl bg-input-pr border border-bord-pr px-3 text-par-s text-lab-pr"
                />
                {syllabus.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSyllabus((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-lab-tr hover:text-red-900 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting} disabled={uploadingCover}>
              Publish Course
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
