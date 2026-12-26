'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Trash2,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { useApp } from '@/components/providers/AppContext';
import { useToast } from '@/components/providers/ToastProvider';
import { apiFetch } from '@/lib/api-client';
import { resolveMediaUrl } from '@/lib/media-url';

interface CourseDetail {
  id: string;
  title: string;
  description: string;
  category: string;
  level: string;
  coverUrl: string;
  fee: number;
  currency: string;
  syllabus: Array<{ title: string; summary: string }>;
  enrollmentsCount: number;
  isEnrolled: boolean;
  isInstructor: boolean;
  instructor?: {
    username: string;
    firstName: string;
    lastName: string;
    avatar: string;
    verified?: boolean;
    bio?: string;
  };
}

export default function CourseDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useApp();
  const { success, error } = useToast();

  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);

  const loadCourse = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ course: CourseDetail }>(`/courses/${params.id}`);
      setCourse(res.course);
    } catch {
      setCourse(null);
    } finally {
      setLoading(false);
    }
  }, [params?.id]);

  useEffect(() => {
    void loadCourse();
  }, [loadCourse]);

  async function handleEnroll() {
    if (!user) {
      router.push('/auth/login');
      return;
    }
    if (!course) return;
    setEnrolling(true);
    try {
      await apiFetch(`/courses/${course.id}`, { method: 'POST' });
      success('Enrolled successfully!');
      await loadCourse();
    } catch (err) {
      error('Enrollment failed', err instanceof Error ? err.message : undefined);
    } finally {
      setEnrolling(false);
    }
  }

  async function handleDelete() {
    if (!course || !window.confirm('Delete this course permanently?')) return;
    try {
      await apiFetch(`/courses/${course.id}`, { method: 'DELETE' });
      success('Course deleted');
      router.push('/courses');
    } catch (err) {
      error('Could not delete course', err instanceof Error ? err.message : undefined);
    }
  }

  return (
    <AppShell hideMobileHeader>
      <div>
        <div className="sticky top-0 z-20 pt-safe px-safe bg-bg-pr/95 backdrop-blur-md border-b border-bord-pr">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/courses"
                className="p-1.5 -ml-1.5 rounded-full text-lab-pr hover:bg-fill-tr shrink-0"
                aria-label="Back to courses"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-title-3 font-bold text-lab-pr truncate">
                {course?.title || 'Course'}
              </h1>
            </div>
            {course?.isInstructor && (
              <Button size="icon" variant="danger" onClick={handleDelete} aria-label="Delete course">
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-4 space-y-4 animate-pulse">
            <div className="h-44 rounded-2xl bg-fill-qt" />
            <div className="h-6 w-2/3 rounded bg-fill-qt" />
          </div>
        ) : !course ? (
          <div className="p-6">
            <EmptyState
              icon={GraduationCap}
              title="Course not found"
              description="This course may have been removed."
              action={
                <Link href="/courses">
                  <Button size="sm" variant="primary">
                    Browse Courses
                  </Button>
                </Link>
              }
            />
          </div>
        ) : (
          <div>
            <div className="h-48 bg-fill-qt overflow-hidden border-b border-bord-tr">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolveMediaUrl(course.coverUrl) || '/assets/covers/default-cover.png'}
                alt={course.title}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="p-4 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Badge variant="outline">{course.category}</Badge>
                  <Badge variant="default" className="capitalize">
                    {course.level.replace('_', ' ')}
                  </Badge>
                  <Badge variant={course.fee > 0 ? 'brand' : 'success'}>
                    {course.fee > 0 ? `${course.currency} ${course.fee.toLocaleString()}` : 'Free'}
                  </Badge>
                </div>
                <h2 className="text-title-2 font-bold text-lab-pr">{course.title}</h2>
                <p className="text-cap-l text-lab-sc inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" />
                  {course.enrollmentsCount} enrolled
                </p>
              </div>

              <div>
                {course.isEnrolled ? (
                  <div className="inline-flex items-center gap-2 rounded-full bg-green-900/12 text-green-900 px-4 py-2 text-par-s font-semibold">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{course.isInstructor ? 'You are the instructor' : 'Enrolled'}</span>
                  </div>
                ) : (
                  <Button size="md" variant="primary" loading={enrolling} onClick={handleEnroll}>
                    <GraduationCap className="h-4 w-4" />
                    <span>
                      {course.fee > 0
                        ? `Enroll for ${course.currency} ${course.fee.toLocaleString()}`
                        : 'Enroll for Free'}
                    </span>
                  </Button>
                )}
              </div>

              <div className="space-y-1.5">
                <h3 className="text-par-l font-bold text-lab-pr">Overview</h3>
                <p className="text-par-n text-lab-pr2 whitespace-pre-line leading-relaxed">
                  {course.description}
                </p>
              </div>

              {course.syllabus.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-par-l font-bold text-lab-pr">Syllabus</h3>
                  <div className="divide-y divide-bord-tr rounded-2xl border border-bord-pr overflow-hidden">
                    {course.syllabus.map((mod, idx) => (
                      <div key={idx} className="px-4 py-3.5 flex items-start gap-3">
                        <span className="size-6 rounded-full bg-fill-qt text-brand-900 text-cap-s font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-par-n font-semibold text-lab-pr flex items-center gap-1.5">
                            <BookOpen className="h-3.5 w-3.5 text-lab-sc shrink-0" />
                            <span>{mod.title}</span>
                          </p>
                          {mod.summary && (
                            <p className="text-cap-l text-lab-sc mt-0.5">{mod.summary}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {course.instructor && (
                <div className="space-y-2">
                  <h3 className="text-par-l font-bold text-lab-pr">Instructor</h3>
                  <Link
                    href={`/@${course.instructor.username}`}
                    className="flex items-center gap-3 p-3 rounded-2xl border border-bord-pr hover:bg-fill-qt/40 transition-colors"
                  >
                    <Avatar
                      src={course.instructor.avatar}
                      alt={course.instructor.username}
                      verified={course.instructor.verified}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="text-par-n font-bold text-lab-pr truncate">
                        {course.instructor.firstName} {course.instructor.lastName}
                      </p>
                      <p className="text-cap-l text-lab-sc truncate">
                        @{course.instructor.username}
                      </p>
                    </div>
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
