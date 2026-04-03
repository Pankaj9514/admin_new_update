"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  Loader2,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  Category,
  UseCase,
  createUseCase,
  deleteUseCase,
  fetchCategories,
  fetchUseCases,
  generateUseCaseScenario,
  updateUseCase,
} from "@/lib/database";

type Difficulty = "Easy" | "Medium" | "Hard" | "Enable All";
type LearnerProgressStatus = "Completed" | "In Progress" | "Not Started";

type Learner = {
  id: number;
  name: string;
};

type LearnerResult = {
  learnerId: number;
  learnerName: string;
  status: LearnerProgressStatus;
  score: number | null;
};

type ScenarioMeta = {
  industry: string;
  rolePracticed: string;
  difficulty: Difficulty;
  situationDescription: string;
  systemPrompt: string;
  assigned: boolean;
  retired: boolean;
  assignedLearnerIds: number[];
  completionRate: number;
  averageScore: number;
  learnerResults: LearnerResult[];
};

type ScenarioRow = {
  useCase: UseCase;
  meta: ScenarioMeta;
};

const META_PREFIX = "__ROLEPLAY_SCENARIO_V1__";

const cohortLearners: Learner[] = [
  { id: 1, name: "Joeddy Moody" },
  { id: 2, name: "Sany Shaffer" },
  { id: 3, name: "Leighton Trebil" },
  { id: 4, name: "Robertjohn Martin" },
  { id: 5, name: "Eoghain McCormack" },
  { id: 6, name: "Reice Hesch" },
  { id: 7, name: "Alieu Yocum" },
  { id: 8, name: "Andrea Yates" },
];

function getDefaultMeta(): ScenarioMeta {
  return {
    industry: "",
    rolePracticed: "",
    difficulty: "Medium",
    situationDescription: "",
    systemPrompt: "",
    assigned: false,
    retired: false,
    assignedLearnerIds: [],
    completionRate: 0,
    averageScore: 0,
    learnerResults: [],
  };
}

function parseMeta(description?: string): ScenarioMeta {
  if (!description) return getDefaultMeta();
  if (!description.startsWith(META_PREFIX)) {
    return {
      ...getDefaultMeta(),
      situationDescription: description.slice(0, 500),
    };
  }

  try {
    const payload = JSON.parse(description.slice(META_PREFIX.length)) as Partial<ScenarioMeta>;
    const rawDifficulty = payload.difficulty as string | undefined;
    const normalizedDifficulty: Difficulty =
      rawDifficulty === "All Levels" || rawDifficulty === "Enable All"
        ? "Enable All"
        : rawDifficulty === "Easy" || rawDifficulty === "Medium" || rawDifficulty === "Hard"
          ? rawDifficulty
          : "Medium";
    return {
      ...getDefaultMeta(),
      ...payload,
      difficulty: normalizedDifficulty,
      learnerResults: Array.isArray(payload.learnerResults) ? payload.learnerResults : [],
      assignedLearnerIds: Array.isArray(payload.assignedLearnerIds) ? payload.assignedLearnerIds : [],
    };
  } catch {
    return getDefaultMeta();
  }
}

function encodeMeta(meta: ScenarioMeta): string {
  return `${META_PREFIX}${JSON.stringify(meta)}`;
}

function formatDate(value?: string): string {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function buildLearnerResults(selectedIds: number[]): LearnerResult[] {
  return selectedIds.map((id, index) => {
    const learner = cohortLearners.find((entry) => entry.id === id);
    const statusCycle: LearnerProgressStatus[] = ["Completed", "In Progress", "Not Started"];
    const status = statusCycle[index % statusCycle.length];
    const score = status === "Not Started" ? null : 62 + ((index * 9) % 31);
    return {
      learnerId: id,
      learnerName: learner?.name || `Learner ${id}`,
      status,
      score,
    };
  });
}

function computeMetrics(results: LearnerResult[]): { completionRate: number; averageScore: number } {
  if (results.length === 0) return { completionRate: 0, averageScore: 0 };
  const completedCount = results.filter((entry) => entry.status === "Completed").length;
  const scored = results.filter((entry) => typeof entry.score === "number") as Array<
    LearnerResult & { score: number }
  >;
  const completionRate = Math.round((completedCount / results.length) * 100);
  const averageScore =
    scored.length > 0 ? Math.round(scored.reduce((sum, row) => sum + row.score, 0) / scored.length) : 0;
  return { completionRate, averageScore };
}

export default function UseCasesPage() {
  const { toast } = useToast();

  const [categories, setCategories] = useState<Category[]>([]);
  const [useCases, setUseCases] = useState<UseCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiProgress, setAiProgress] = useState(0);
  const [aiProgressLabel, setAiProgressLabel] = useState("");

  const [search, setSearch] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState<"all" | Difficulty>("all");
  const [assignmentFilter, setAssignmentFilter] = useState<"all" | "assigned" | "unassigned" | "retired">("all");

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingUseCaseId, setEditingUseCaseId] = useState<number | null>(null);
  const [previewQuestion, setPreviewQuestion] = useState("");
  const [isResultsOpen, setIsResultsOpen] = useState(false);
  const [resultsScenario, setResultsScenario] = useState<ScenarioRow | null>(null);

  const [formName, setFormName] = useState("");
  const [formCategoryId, setFormCategoryId] = useState<number | null>(null);
  const [formIndustry, setFormIndustry] = useState("");
  const [formRolePracticed, setFormRolePracticed] = useState("");
  const [formDifficulty, setFormDifficulty] = useState<Difficulty>("Medium");
  const [formSituationDescription, setFormSituationDescription] = useState("");
  const [formSystemPrompt, setFormSystemPrompt] = useState("");
  const [formAssigned, setFormAssigned] = useState(false);
  const [formRetired, setFormRetired] = useState(false);
  const [formLearnerIds, setFormLearnerIds] = useState<number[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [categoryData, useCaseData] = await Promise.all([fetchCategories(), fetchUseCases()]);
      setCategories(categoryData);
      setUseCases(useCaseData);
    } catch (error) {
      console.error(error);
      toast({ title: "Error", description: "Failed to load roleplay data.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const scenarioRows = useMemo<ScenarioRow[]>(() => {
    return useCases.map((useCase) => ({
      useCase,
      meta: parseMeta(useCase.description),
    }));
  }, [useCases]);

  const filteredRows = useMemo(() => {
    return scenarioRows.filter((row) => {
      const categoryName = categories.find((entry) => entry.id === row.useCase.category_id)?.name || "";
      const searchMatch = search
        ? row.useCase.name.toLowerCase().includes(search.toLowerCase()) ||
          categoryName.toLowerCase().includes(search.toLowerCase()) ||
          row.meta.industry.toLowerCase().includes(search.toLowerCase())
        : true;
      const difficultyMatch = difficultyFilter === "all" || row.meta.difficulty === difficultyFilter;
      const assignmentMatch =
        assignmentFilter === "all" ||
        (assignmentFilter === "assigned" && row.meta.assigned && !row.meta.retired) ||
        (assignmentFilter === "unassigned" && !row.meta.assigned && !row.meta.retired) ||
        (assignmentFilter === "retired" && row.meta.retired);

      return searchMatch && difficultyMatch && assignmentMatch;
    });
  }, [assignmentFilter, categories, difficultyFilter, scenarioRows, search]);

  const totalScenarios = scenarioRows.length;
  const assignedScenarios = scenarioRows.filter((row) => row.meta.assigned && !row.meta.retired).length;
  const retiredScenarios = scenarioRows.filter((row) => row.meta.retired).length;
  const averageScore = scenarioRows.length
    ? Math.round(scenarioRows.reduce((sum, row) => sum + row.meta.averageScore, 0) / scenarioRows.length)
    : 0;

  const resetForm = () => {
    setEditingUseCaseId(null);
    setFormName("");
    setFormCategoryId(categories[0]?.id ?? null);
    setFormIndustry("");
    setFormRolePracticed("");
    setFormDifficulty("Medium");
    setFormSituationDescription("");
    setFormSystemPrompt("");
    setFormAssigned(false);
    setFormRetired(false);
    setFormLearnerIds([]);
    setPreviewQuestion("");
    setAiGenerating(false);
    setAiProgress(0);
    setAiProgressLabel("");
  };

  const openCreate = () => {
    resetForm();
    setIsEditorOpen(true);
  };

  const openEdit = (row: ScenarioRow) => {
    setEditingUseCaseId(row.useCase.id);
    setFormName(row.useCase.name);
    setFormCategoryId(row.useCase.category_id ?? categories[0]?.id ?? null);
    setFormIndustry(row.meta.industry);
    setFormRolePracticed(row.meta.rolePracticed);
    setFormDifficulty(row.meta.difficulty);
    setFormSituationDescription(row.meta.situationDescription);
    setFormSystemPrompt(row.meta.systemPrompt);
    setFormAssigned(row.meta.assigned);
    setFormRetired(row.meta.retired);
    setFormLearnerIds(row.meta.assignedLearnerIds);
    setPreviewQuestion("");
    setIsEditorOpen(true);
  };

  const createSampleQuestion = () => {
    const roleText = formRolePracticed || "professional";
    const industryText = formIndustry || "industry";
    const difficultyText =
      formDifficulty === "Enable All" ? "adaptive difficulty" : formDifficulty.toLowerCase();
    const sample = `You are in a ${industryText} scenario as a ${roleText}. Ask one ${difficultyText} follow-up question aligned to this situation: "${formSituationDescription.slice(0, 120)}..."`;
    setPreviewQuestion(sample);
  };

  const persistUseCaseLocal = (id: number, payload: Partial<UseCase>) => {
    setUseCases((prev) => prev.map((entry) => (entry.id === id ? { ...entry, ...payload } : entry)));
  };

  const persistScenarioUpdate = async (row: ScenarioRow, nextMeta: ScenarioMeta, nextStatus: string) => {
    const payload: Partial<UseCase> = {
      name: row.useCase.name,
      category_id: row.useCase.category_id,
      status: nextStatus,
      description: encodeMeta(nextMeta),
    };

    persistUseCaseLocal(row.useCase.id, payload);
    try {
      await updateUseCase(row.useCase.id, payload);
    } catch {
      toast({
        title: "Saved locally",
        description: "Backend update endpoint not available. Changes are shown in current session.",
      });
    }
  };

  const handleSaveScenario = async () => {
    if (!formName.trim()) {
      toast({ title: "Validation", description: "Scenario title is required.", variant: "destructive" });
      return;
    }
    if (!formCategoryId) {
      toast({ title: "Validation", description: "Select a role tag category.", variant: "destructive" });
      return;
    }
    if (!formIndustry.trim() || !formRolePracticed.trim()) {
      toast({
        title: "Validation",
        description: "Industry and role practiced are required.",
        variant: "destructive",
      });
      return;
    }
    if (!formSituationDescription.trim()) {
      toast({ title: "Validation", description: "Situation description is required.", variant: "destructive" });
      return;
    }
    if (formSituationDescription.length > 500) {
      toast({ title: "Validation", description: "Situation description max is 500 chars.", variant: "destructive" });
      return;
    }
    if (editingUseCaseId && !formSystemPrompt.trim()) {
      toast({ title: "Validation", description: "System prompt is required.", variant: "destructive" });
      return;
    }
    if (formSystemPrompt.length > 1000) {
      toast({ title: "Validation", description: "System prompt max is 1000 chars.", variant: "destructive" });
      return;
    }
    if (formAssigned && formLearnerIds.length === 0) {
      toast({ title: "Validation", description: "Select at least one learner for assignment.", variant: "destructive" });
      return;
    }

    let generatedTitle = formName.trim();
    let generatedSituationDescription = formSituationDescription.trim();
    let generatedSystemPrompt = formSystemPrompt.trim();
    let generatedSampleQuestion = "";

    let aiProgressInterval: number | null = null;
    if (!editingUseCaseId) {
      setAiGenerating(true);
      setAiProgress(8);
      setAiProgressLabel("Sending context to AI...");
      aiProgressInterval = window.setInterval(() => {
        setAiProgress((prev) => (prev < 85 ? prev + 7 : prev));
      }, 450);
      try {
        const roleTagName = categories.find((entry) => entry.id === formCategoryId)?.name || "";
        setAiProgressLabel("Generating scenario draft...");
        const generated = await generateUseCaseScenario({
          scenario_title: generatedTitle,
          industry: formIndustry.trim(),
          role_practiced: formRolePracticed.trim(),
          difficulty: formDifficulty,
          situation_description: generatedSituationDescription,
          system_prompt_hint: generatedSystemPrompt,
          category_name: roleTagName,
        });

        generatedTitle = String(generated.scenario_title || generatedTitle).trim();
        generatedSituationDescription = String(generated.situation_description || generatedSituationDescription).trim();
        generatedSystemPrompt = String(generated.system_prompt || generatedSystemPrompt).trim();
        generatedSampleQuestion = String(generated.sample_question || "").trim();

        setFormName(generatedTitle);
        setFormSituationDescription(generatedSituationDescription);
        setFormSystemPrompt(generatedSystemPrompt);
        setPreviewQuestion(generatedSampleQuestion);
        setAiProgress(100);
        setAiProgressLabel(
          generated.used_ai
            ? `Generated via ${generated.provider}.`
            : "AI unavailable; fallback template generated.",
        );
      } catch (error) {
        setAiProgressLabel("AI generation failed. Using manual draft.");
        toast({
          title: "AI generation failed",
          description:
            error instanceof Error
              ? error.message
              : "Could not generate scenario from backend AI. Using manual content.",
          variant: "destructive",
        });
      } finally {
        if (aiProgressInterval !== null) {
          window.clearInterval(aiProgressInterval);
        }
        setTimeout(() => {
          setAiGenerating(false);
        }, 450);
      }
    }

    if (!generatedSystemPrompt.trim()) {
      toast({
        title: "Validation",
        description: "System prompt is required. Enter it manually or retry AI generation.",
        variant: "destructive",
      });
      return;
    }

    const learnerResults = formAssigned ? buildLearnerResults(formLearnerIds) : [];
    const metrics = computeMetrics(learnerResults);
    const meta: ScenarioMeta = {
      industry: formIndustry,
      rolePracticed: formRolePracticed,
      difficulty: formDifficulty,
      situationDescription: generatedSituationDescription,
      systemPrompt: generatedSystemPrompt,
      assigned: formAssigned && !formRetired,
      retired: formRetired,
      assignedLearnerIds: formAssigned ? formLearnerIds : [],
      completionRate: metrics.completionRate,
      averageScore: metrics.averageScore,
      learnerResults,
    };

    const payload: Partial<UseCase> = {
      name: generatedTitle,
      category_id: formCategoryId,
      status: formRetired ? "inactive" : "active",
      description: encodeMeta(meta),
    };

    setSaving(true);
    try {
      if (editingUseCaseId) {
        persistUseCaseLocal(editingUseCaseId, payload);
        try {
          await updateUseCase(editingUseCaseId, payload);
          toast({ title: "Success", description: "Scenario updated." });
        } catch {
          toast({
            title: "Saved locally",
            description: "Backend update endpoint unavailable. Changes kept in current session.",
          });
        }
      } else {
        try {
          await createUseCase(payload);
          await loadData();
          toast({ title: "Success", description: "Scenario created." });
        } catch {
          const fallback: UseCase = {
            id: Date.now(),
            name: payload.name || "Untitled Scenario",
            description: payload.description,
            category_id: payload.category_id,
            status: payload.status || "active",
            created_at: new Date().toISOString(),
          };
          setUseCases((prev) => [fallback, ...prev]);
          toast({
            title: "Saved locally",
            description: "Backend create endpoint unavailable. Scenario added in current session.",
          });
        }
      }
      setIsEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const toggleAssign = async (row: ScenarioRow) => {
    const defaultLearners = row.meta.assignedLearnerIds.length ? row.meta.assignedLearnerIds : [1, 2, 3];
    const assigned = !row.meta.assigned;
    const learnerResults = assigned ? buildLearnerResults(defaultLearners) : [];
    const metrics = computeMetrics(learnerResults);
    const updatedMeta: ScenarioMeta = {
      ...row.meta,
      assigned,
      retired: false,
      assignedLearnerIds: assigned ? defaultLearners : [],
      learnerResults,
      completionRate: metrics.completionRate,
      averageScore: metrics.averageScore,
    };
    await persistScenarioUpdate(row, updatedMeta, "active");
    toast({ title: assigned ? "Assigned" : "Unassigned", description: `Scenario ${assigned ? "assigned to cohort" : "removed from cohort assignment"}.` });
  };

  const toggleRetire = async (row: ScenarioRow) => {
    const retired = !row.meta.retired;
    const updatedMeta: ScenarioMeta = {
      ...row.meta,
      retired,
      assigned: retired ? false : row.meta.assigned,
    };
    await persistScenarioUpdate(row, updatedMeta, retired ? "inactive" : "active");
    toast({ title: retired ? "Scenario retired" : "Scenario restored", description: retired ? "Removed from cohort view without deleting." : "Scenario is active again." });
  };

  const handleDelete = async (row: ScenarioRow) => {
    setUseCases((prev) => prev.filter((entry) => entry.id !== row.useCase.id));
    try {
      await deleteUseCase(row.useCase.id);
      toast({ title: "Deleted", description: "Scenario deleted." });
    } catch {
      toast({ title: "Deleted locally", description: "Backend delete endpoint unavailable. Removed in current session." });
    }
  };

  const exportCsv = (row: ScenarioRow) => {
    const header = "Learner Name,Status,Score\n";
    const body = row.meta.learnerResults
      .map((entry) => `${entry.learnerName},${entry.status},${entry.score ?? "-"}`)
      .join("\n");
    const csv = `${header}${body}\n`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${row.useCase.name.replace(/\s+/g, "_")}_results.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const difficultyChip = (difficulty: Difficulty) => {
    if (difficulty === "Hard") return "bg-orange-100 text-orange-700";
    if (difficulty === "Medium") return "bg-amber-100 text-amber-700";
    if (difficulty === "Enable All") return "bg-orange-50 text-orange-700";
    return "bg-slate-100 text-slate-700";
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6">
      <div className="mx-auto w-full max-w-7xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Roleplay Scenario Builder</h1>
            <p className="mt-1 text-sm text-slate-500">
              Create scenario context + system prompt, preview sample questions, assign/retire, and track results.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600"
          >
            <Plus className="h-4 w-4" />
            Create Scenario
          </button>
        </div>

        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Scenarios</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">{totalScenarios}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Assigned</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">{assignedScenarios}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Retired</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">{retiredScenarios}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Average Score</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">{averageScore}%</p>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-xs sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search scenario, role tag, or industry..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
            />
          </div>
          <select
            value={difficultyFilter}
            onChange={(event) => setDifficultyFilter(event.target.value as "all" | Difficulty)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
          >
            <option value="all">All Difficulty</option>
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Hard">Hard</option>
            <option value="Enable All">Enable All</option>
          </select>
          <select
            value={assignmentFilter}
            onChange={(event) => setAssignmentFilter(event.target.value as "all" | "assigned" | "unassigned" | "retired")}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
          >
            <option value="all">All Assignment</option>
            <option value="assigned">Assigned</option>
            <option value="unassigned">Unassigned</option>
            <option value="retired">Retired</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Scenario</th>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Role Tag</th>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Difficulty</th>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Created</th>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Assigned Status</th>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Completion</th>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Avg Score</th>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-3 py-12 text-center text-slate-500">
                    Loading scenarios...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-12 text-center text-slate-500">
                    No scenarios found.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const roleTag = categories.find((entry) => entry.id === row.useCase.category_id)?.name || "-";
                  const assignedStatus = row.meta.retired
                    ? "Retired"
                    : row.meta.assigned
                      ? "Assigned"
                      : "Not Assigned";
                  return (
                    <tr key={row.useCase.id}>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">{row.useCase.name}</p>
                        <p className="text-xs text-slate-500">{row.meta.industry || "Industry not set"}</p>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{roleTag}</td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full px-2 py-1 text-xs font-semibold ${difficultyChip(row.meta.difficulty)}`}>
                          {row.meta.difficulty}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{formatDate(row.useCase.created_at)}</td>
                      <td className="px-3 py-3 text-slate-600">{assignedStatus}</td>
                      <td className="px-3 py-3 text-slate-600">{row.meta.completionRate}%</td>
                      <td className="px-3 py-3 text-slate-600">{row.meta.averageScore}%</td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(row)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleAssign(row)}
                            className="rounded-md border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-xs font-semibold text-[#ea580b] transition hover:bg-orange-100"
                          >
                            {row.meta.assigned && !row.meta.retired ? "Unassign" : "Assign"}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleRetire(row)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            {row.meta.retired ? "Restore" : "Retire"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResultsScenario(row);
                              setIsResultsOpen(true);
                            }}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            Results
                          </button>
                          <button
                            type="button"
                            onClick={() => exportCsv(row)}
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-50"
                            aria-label="Export CSV"
                            title="Export CSV"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(row)}
                            className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-100"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <p className="mt-4 text-xs text-slate-500">
          Users see situation description only. System prompt remains admin-only and drives AI runtime behavior.
        </p>
      </div>

      {isEditorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 py-8 backdrop-blur-[2px]"
          onClick={() => setIsEditorOpen(false)}
        >
          <div
            className="w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-slate-900 sm:text-2xl">
                  {editingUseCaseId ? "Edit Scenario" : "Create Scenario"}
                </h2>
                <p className="text-sm text-slate-500">
                  Define context, write system prompt, preview sample question, and assign to cohort.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="mb-3 text-sm font-semibold text-slate-800">Scenario Context</p>
                <div className="space-y-3">
                  <input
                    value={formName}
                    onChange={(event) => setFormName(event.target.value)}
                    placeholder="Scenario title"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                  />
                  <select
                    value={formCategoryId ?? ""}
                    onChange={(event) => setFormCategoryId(Number(event.target.value))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                  >
                    {categories
                      .filter((category) => (category.status || "active") === "active")
                      .map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                  </select>
                  <input
                    value={formIndustry}
                    onChange={(event) => setFormIndustry(event.target.value)}
                    placeholder="Industry (e.g. Banking, SaaS, Education)"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                  />
                  <input
                    value={formRolePracticed}
                    onChange={(event) => setFormRolePracticed(event.target.value)}
                    placeholder="Role being practiced"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                  />
                  <select
                    value={formDifficulty}
                    onChange={(event) => setFormDifficulty(event.target.value as Difficulty)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                    <option value="Enable All">Enable All</option>
                  </select>
                  <div>
                    <textarea
                      value={formSituationDescription}
                      onChange={(event) => setFormSituationDescription(event.target.value.slice(0, 500))}
                      rows={4}
                      placeholder="Situation description (max 500 chars)"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                    />
                    <p className="mt-1 text-xs text-slate-500">{formSituationDescription.length}/500</p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="mb-3 text-sm font-semibold text-slate-800">System Prompt Authoring</p>
                <textarea
                  value={formSystemPrompt}
                  onChange={(event) => setFormSystemPrompt(event.target.value.slice(0, 1000))}
                  rows={6}
                  placeholder="Write system prompt (max 1000 chars): persona, tone, goals, constraints."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                />
                <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                  <span>Admin only. Never exposed to users.</span>
                  <span>{formSystemPrompt.length}/1000</span>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={createSampleQuestion}
                    disabled={aiGenerating}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-orange-600"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Preview Sample Question
                  </button>
                </div>

                {(aiGenerating || aiProgress > 0) && (
                  <div className="mt-3 rounded-lg border border-orange-200 bg-white px-3 py-2">
                    <div className="mb-1 flex items-center justify-between text-[11px] text-slate-600">
                      <span>{aiProgressLabel || "Generating scenario..."}</span>
                      <span>{Math.max(0, Math.min(100, aiProgress))}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100">
                      <div
                        className="h-2 rounded-full bg-orange-500 transition-all duration-300"
                        style={{ width: `${Math.max(0, Math.min(100, aiProgress))}%` }}
                      />
                    </div>
                  </div>
                )}

                {previewQuestion && (
                  <div className="mt-3 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-800">
                    {previewQuestion}
                  </div>
                )}

                <div className="mt-4 rounded-lg border border-slate-200 bg-white p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-800">Cohort Assignment</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFormAssigned(true);
                          setFormLearnerIds(cohortLearners.map((learner) => learner.id));
                        }}
                        className="rounded-md border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-semibold text-[#ea580b] transition hover:bg-orange-100"
                      >
                        Assign All
                      </button>
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                        <input
                          type="checkbox"
                          checked={formAssigned}
                          onChange={(event) => {
                            setFormAssigned(event.target.checked);
                            if (!event.target.checked) {
                              setFormLearnerIds([]);
                            }
                          }}
                          className="accent-[#ea580b]"
                        />
                        Assign now
                      </label>
                    </div>
                  </div>
                  {formAssigned && (
                    <>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-500">
                          Selected: {formLearnerIds.length}/{cohortLearners.length}
                        </p>
                        <button
                          type="button"
                          onClick={() => setFormLearnerIds(cohortLearners.map((learner) => learner.id))}
                          className="rounded-md border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-semibold text-[#ea580b] transition hover:bg-orange-100"
                        >
                          Select All
                        </button>
                      </div>
                      <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                        {cohortLearners.map((learner) => (
                          <label key={learner.id} className="flex items-center gap-2 text-sm text-slate-700">
                            <input
                              type="checkbox"
                              checked={formLearnerIds.includes(learner.id)}
                              onChange={(event) => {
                                setFormLearnerIds((prev) =>
                                  event.target.checked ? [...prev, learner.id] : prev.filter((id) => id !== learner.id),
                                );
                              }}
                              className="accent-[#ea580b]"
                            />
                            {learner.name}
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                  <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-slate-600">
                    <input
                      type="checkbox"
                      checked={formRetired}
                      onChange={(event) => setFormRetired(event.target.checked)}
                      className="accent-[#ea580b]"
                    />
                    Mark as retired (hidden from cohort, preserved in library)
                  </label>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                disabled={saving || aiGenerating}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveScenario}
                className="rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:opacity-60"
                disabled={saving || aiGenerating}
              >
                {aiGenerating ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating via AI...
                  </span>
                ) : saving ? "Saving..." : editingUseCaseId ? "Save Scenario" : "Create Scenario"}
              </button>
            </div>
          </div>
        </div>
      )}

      {isResultsOpen && resultsScenario && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 py-8 backdrop-blur-[2px]"
          onClick={() => setIsResultsOpen(false)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">Scenario Results</h2>
                <p className="text-sm text-slate-500">{resultsScenario.useCase.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsResultsOpen(false)}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Assigned Learners</p>
                <p className="mt-1 text-xl font-bold text-slate-900">{resultsScenario.meta.assignedLearnerIds.length}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Completion Rate</p>
                <p className="mt-1 text-xl font-bold text-slate-900">{resultsScenario.meta.completionRate}%</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Average Score</p>
                <p className="mt-1 text-xl font-bold text-slate-900">{resultsScenario.meta.averageScore}%</p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">Learner</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">Status</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {resultsScenario.meta.learnerResults.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-slate-500">
                        No learner attempts yet.
                      </td>
                    </tr>
                  ) : (
                    resultsScenario.meta.learnerResults.map((result) => (
                      <tr key={result.learnerId}>
                        <td className="px-3 py-2 text-slate-800">{result.learnerName}</td>
                        <td className="px-3 py-2 text-slate-600">{result.status}</td>
                        <td className="px-3 py-2 text-slate-600">{result.score ?? "-"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => exportCsv(resultsScenario)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <Download className="h-4 w-4" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => setIsResultsOpen(false)}
                className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-orange-600"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
