import {
  BookMarked,
  BookOpen,
  ClipboardCheck,
  FileSignature,
  FileText,
  PlayCircle,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";

import type { CourseContent } from "@/lib/types";

export type CourseCategory = "DEVELOPMENTS" | "DESIGN" | "MARKETING" | "DATA SCIENCE";

export type Course = {
  id: number;
  title: string;
  category: CourseCategory;
  rating: number;
  students: string;
  price: string;
  image: string;
  description: string;
  status: string;
  version: number;
  sourceName: string;
  topicTag: string;
  roleTag: string;
  microLessons: Array<{
    title: string;
    description: string;
    durationMinutes: number;
    script?: string;
    audioUrl?: string;
    presenterName?: string;
    presenterAvatarUrl?: string;
  }>;
  createdAt: string;
};

export type LearningPathWizardStep = 1 | 2 | 3 | 4 | 5 | 6;

export type LibraryItem = {
  id: number;
  title: string;
  chapters: number;
  description: string;
  date: string;
};

export type Learner = {
  id: number;
  name: string;
  avatar: string;
  tags: string[];
};

const normalizeCourseCategory = (rawValue?: string): CourseCategory => {
  const normalized = (rawValue || "").toUpperCase().replace(/_/g, " ").trim();
  if (normalized === "DESIGN") return "DESIGN";
  if (normalized === "MARKETING") return "MARKETING";
  if (normalized === "DATA SCIENCE") return "DATA SCIENCE";
  return "DEVELOPMENTS";
};

const resolveAssetUrl = (value?: string): string => {
  const normalized = String(value || "").trim();
  if (!normalized) return "";
  if (normalized.startsWith("http://") || normalized.startsWith("https://")) return normalized;
  const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api").replace(/\/api\/?$/, "");
  const path = normalized.startsWith("/") ? normalized : `/${normalized}`;
  return `${base}${path}`;
};

export const mapCourseRecord = (record: CourseContent): Course => {
  const title = record.version && record.version > 1 ? `${record.title} v${record.version}` : record.title;
  const studentsCount = Number(record.students_count || 0);
  const metadata = (record.metadata_fields || {}) as Record<string, unknown>;
  const rawLessons = Array.isArray(metadata.micro_lessons) ? metadata.micro_lessons : [];
  const microLessons = rawLessons
    .filter((lesson): lesson is Record<string, unknown> => !!lesson && typeof lesson === "object")
    .map((lesson, index) => {
      const rawDuration = Number(lesson.durationMinutes ?? lesson.duration_minutes ?? 5);
      return {
        title: String(lesson.title || `Micro-Lesson ${index + 1}`),
        description: String(lesson.description || ""),
        durationMinutes: Math.max(3, Math.min(7, Number.isFinite(rawDuration) ? rawDuration : 5)),
        script: lesson.script ? String(lesson.script) : "",
        audioUrl: resolveAssetUrl(
          lesson.audioUrl
          ? String(lesson.audioUrl)
          : lesson.audio_url
            ? String(lesson.audio_url)
            : "",
        ),
        presenterName: lesson.presenterName
          ? String(lesson.presenterName)
          : lesson.presenter_name
            ? String(lesson.presenter_name)
            : "",
        presenterAvatarUrl: resolveAssetUrl(
          lesson.presenterAvatarUrl
          ? String(lesson.presenterAvatarUrl)
          : lesson.presenter_avatar_url
            ? String(lesson.presenter_avatar_url)
            : "",
        ),
      };
    });

  return {
    id: record.id,
    title: title || "Untitled Course",
    category: normalizeCourseCategory(record.category),
    rating: Number(record.rating || 0),
    students: studentsCount.toLocaleString("en-US"),
    price: record.price || "$0.00",
    image: record.image_url || `https://picsum.photos/seed/course-${record.id}/900/520`,
    description: String(record.description || ""),
    status: String(record.status || "draft"),
    version: Number(record.version || 1),
    sourceName: String(metadata.source_name || ""),
    topicTag: String(metadata.topic_tag || ""),
    roleTag: String(metadata.role_tag || ""),
    microLessons,
    createdAt: String(record.created_at || ""),
  };
};

const categoryColors: Record<CourseCategory, { bg: string; text: string }> = {
  DEVELOPMENTS: { bg: "#fff7ed", text: "#ea580b" },
  DESIGN: { bg: "#fff7ed", text: "#ea580b" },
  MARKETING: { bg: "#fff7ed", text: "#ea580b" },
  "DATA SCIENCE": { bg: "#fff7ed", text: "#ea580b" },
};

export type ContentOption = {
  id: string;
  title: string;
  description: string;
  aiPowered?: boolean;
  icon: LucideIcon;
  iconBg: string;
  iconColor: string;
};

export const contentOptions: ContentOption[] = [
  {
    id: "course",
    title: "Course",
    description: "Create and publish educational content for learners.",
    icon: BookOpen,
    iconBg: "#fff7ed",
    iconColor: "#ea580b",
  },
  {
    id: "page",
    title: "Page",
    description: "Create a standalone page containing educational content.",
    aiPowered: true,
    icon: FileText,
    iconBg: "#fff7ed",
    iconColor: "#ea580b",
  },
  {
    id: "quiz",
    title: "Quiz",
    description: "Create an assessment that evaluates learners understanding of the material.",
    aiPowered: true,
    icon: ClipboardCheck,
    iconBg: "#fff7ed",
    iconColor: "#ea580b",
  },
  {
    id: "assignment",
    title: "Assignment",
    description: "Create assignments for learners to do within a certain deadline.",
    icon: FileSignature,
    iconBg: "#fff7ed",
    iconColor: "#ea580b",
  },
  {
    id: "learning-path",
    title: "Learning path",
    description: "Create a structured and sequenced journey for learners to follow.",
    icon: Workflow,
    iconBg: "#fff7ed",
    iconColor: "#ea580b",
  },
  {
    id: "wiki",
    title: "Wiki",
    description: "Create a knowledge base where information related to the course.",
    icon: BookMarked,
    iconBg: "#fff7ed",
    iconColor: "#ea580b",
  },
];

function StarRating({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => {
        const filled = i <= Math.floor(rating);
        const half = i === Math.floor(rating) + 1 && rating % 1 >= 0.5;
        return (
          <span
            key={i}
            className="text-sm leading-none"
            style={{ color: filled || half ? "#f59e0b" : "#e5e7eb" }}
          >
            ★
          </span>
        );
      })}
      <span className="ml-1 text-xs font-semibold text-slate-700">{rating.toFixed(1)}</span>
    </div>
  );
}

export function CourseCard({
  course,
  onOpen,
  onPlay,
}: {
  course: Course;
  onOpen: (course: Course) => void;
  onPlay?: (course: Course) => void;
}) {
  const catStyle = categoryColors[course.category] || categoryColors.DEVELOPMENTS;
  const hasNarration = course.microLessons.some((lesson) => Boolean(lesson.audioUrl));

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={() => onOpen(course)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(course);
        }
      }}
      className="group cursor-pointer overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-xl"
    >
      <div className="h-48 overflow-hidden bg-slate-100">
        <img
          src={course.image}
          alt={course.title}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = `https://picsum.photos/seed/course-${course.id}/900/520`;
          }}
        />
      </div>

      <div className="flex min-h-48 flex-col p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <span
            className="rounded-full px-3 py-1 text-[10px] font-bold tracking-wide uppercase"
            style={{ backgroundColor: catStyle.bg, color: catStyle.text }}
          >
            {course.category}
          </span>
          <StarRating rating={course.rating} />
        </div>

        <h3 className="mb-4 line-clamp-2 flex-1 text-sm font-semibold leading-6 text-slate-900">
          {course.title}
        </h3>

        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Users className="h-3.5 w-3.5" />
            <span>
              <strong className="font-semibold text-slate-700">{course.students}</strong> students
            </span>
          </div>
          <span className="text-sm font-bold" style={{ color: "#ea580b" }}>
            {course.price}
          </span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#ea580b]">View full content</p>
          {hasNarration && onPlay ? (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onPlay(course);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 text-[11px] font-semibold text-orange-700 transition hover:bg-orange-100"
            >
              <PlayCircle className="h-3.5 w-3.5" />
              Play Course
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export const libraryItems: LibraryItem[] = [
  {
    id: 1,
    title: "Creating More Attractive Design",
    chapters: 10,
    description: "In this course, you will learn principles and techniques behind creating more attractive design.",
    date: "July 8, 2016 10:30 AM",
  },
  {
    id: 2,
    title: "Consistantbility Margin and padding",
    chapters: 10,
    description: "Enhance button accessibility for improved user interface.",
    date: "July 8, 2016 10:30 AM",
  },
  {
    id: 3,
    title: "Good Space to design element card",
    chapters: 10,
    description: "Ample space for crafting stylish element cards.",
    date: "July 8, 2016 10:30 AM",
  },
  {
    id: 4,
    title: "How to lay outing clean design",
    chapters: 10,
    description: "Test your understanding of button design principles and methodology in this interactive quiz.",
    date: "July 8, 2016 10:30 AM",
  },
  {
    id: 5,
    title: "Design screen pattern",
    chapters: 8,
    description: "Pattern systems to keep layouts consistent across devices.",
    date: "July 9, 2016 11:00 AM",
  },
  {
    id: 6,
    title: "Mobile and Desktop Direction Layout",
    chapters: 7,
    description: "Design responsive direction and hierarchy for all breakpoints.",
    date: "July 9, 2016 11:30 AM",
  },
];

export const learners: Learner[] = [
  { id: 1, name: "Joeddy Moody", avatar: "https://i.pravatar.cc/96?img=11", tags: ["UI Design", "Design"] },
  { id: 2, name: "Sany Shaffer", avatar: "https://i.pravatar.cc/96?img=12", tags: ["UI Design", "Design"] },
  { id: 3, name: "Leighton Trebil", avatar: "https://i.pravatar.cc/96?img=13", tags: ["UI Design", "Design"] },
  { id: 4, name: "Robertjohn Martin", avatar: "https://i.pravatar.cc/96?img=14", tags: ["UI Design", "Design"] },
  { id: 5, name: "Eoghain McCormack", avatar: "https://i.pravatar.cc/96?img=15", tags: ["UI Design", "Design"] },
  { id: 6, name: "Reice Hesch", avatar: "https://i.pravatar.cc/96?img=16", tags: ["UI Design", "Design"] },
  { id: 7, name: "Alieu Yocum", avatar: "https://i.pravatar.cc/96?img=17", tags: ["UI Design", "Design"] },
  { id: 8, name: "Andrea Yates", avatar: "https://i.pravatar.cc/96?img=18", tags: ["UI Design", "Design"] },
  { id: 9, name: "Pele Cataldi", avatar: "https://i.pravatar.cc/96?img=19", tags: ["UI Design", "Design"] },
  { id: 10, name: "Duriel Ripka", avatar: "https://i.pravatar.cc/96?img=20", tags: ["UI Design", "Design"] },
  { id: 11, name: "Darrel Caswell", avatar: "https://i.pravatar.cc/96?img=21", tags: ["UI Design", "Design"] },
  { id: 12, name: "Zacharius Trusela", avatar: "https://i.pravatar.cc/96?img=22", tags: ["UI Design", "Design"] },
];
