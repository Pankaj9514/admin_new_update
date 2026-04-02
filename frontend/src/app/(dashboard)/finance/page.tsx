"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Loader2, RefreshCw, Wallet } from "lucide-react";
import {
  createFinanceRecord,
  fetchFinanceRecords,
  fetchFinanceSummary,
  FinanceRecord,
  FinanceRecordStatus,
  FinanceRecordType,
  FinanceSummary,
} from "@/lib/database";
import { useToast } from "@/hooks/use-toast";

const RECORD_TYPES: FinanceRecordType[] = ["payment", "revenue", "refund", "payout"];
const RECORD_STATUSES: FinanceRecordStatus[] = ["pending", "completed", "failed", "cancelled"];

const EMPTY_SUMMARY: FinanceSummary = {
  currency: "INR",
  net_revenue: 0,
  metrics: {
    payment: { count: 0, total_amount: 0 },
    revenue: { count: 0, total_amount: 0 },
    refund: { count: 0, total_amount: 0 },
    payout: { count: 0, total_amount: 0 },
  },
};

const toCurrency = (value: number, currency = "INR") =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(value || 0);

export default function FinancePage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [summary, setSummary] = useState<FinanceSummary>(EMPTY_SUMMARY);
  const [records, setRecords] = useState<FinanceRecord[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | FinanceRecordStatus>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | FinanceRecordType>("all");
  const [formType, setFormType] = useState<FinanceRecordType>("payment");
  const [formAmount, setFormAmount] = useState("");
  const [formReference, setFormReference] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formStatus, setFormStatus] = useState<FinanceRecordStatus>("completed");

  const loadFinance = useCallback(async () => {
    setLoading(true);
    try {
      const [nextSummary, nextRecords] = await Promise.all([
        fetchFinanceSummary(),
        fetchFinanceRecords({
          status: statusFilter === "all" ? undefined : statusFilter,
          search: search.trim() || undefined,
          limit: 200,
        }),
      ]);
      setSummary(nextSummary);
      setRecords(nextRecords);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to load finance module.";
      toast({
        title: "Finance unavailable",
        description: message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, toast]);

  useEffect(() => {
    loadFinance();
  }, [loadFinance]);

  const filteredRecords = useMemo(() => {
    if (typeFilter === "all") return records;
    return records.filter((record) => record.record_type === typeFilter);
  }, [records, typeFilter]);

  const handleCreateRecord = async () => {
    const amount = Number(formAmount || 0);
    if (!amount || amount < 0) {
      toast({ title: "Invalid amount", description: "Please enter a valid positive amount.", variant: "destructive" });
      return;
    }

    setCreating(true);
    try {
      await createFinanceRecord(formType, {
        amount,
        status: formStatus,
        reference_id: formReference.trim() || undefined,
        description: formDescription.trim() || undefined,
      });
      setFormAmount("");
      setFormReference("");
      setFormDescription("");
      setFormStatus("completed");
      toast({ title: "Record created", description: "Finance record was added successfully." });
      loadFinance();
    } catch (error) {
      toast({
        title: "Create failed",
        description: error instanceof Error ? error.message : "Unable to create finance record.",
        variant: "destructive",
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="p-6 lg:p-8 animate-fade-in space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-foreground">Finance</h1>
          <p className="text-muted-foreground mt-1">Payments, revenue, refunds, and payouts.</p>
        </div>
        <Button variant="outline" onClick={loadFinance} disabled={loading}>
          {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        <Card className="border-border">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Net Revenue</p>
            <p className="text-2xl font-bold">{toCurrency(summary.net_revenue, summary.currency)}</p>
          </CardContent>
        </Card>
        {RECORD_TYPES.map((type) => (
          <Card key={type} className="border-border">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground capitalize">{type}</p>
              <p className="text-xl font-semibold">{toCurrency(summary.metrics[type].total_amount, summary.currency)}</p>
              <p className="text-xs text-muted-foreground">{summary.metrics[type].count} records</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card className="xl:col-span-2 border-border">
          <CardHeader>
            <CardTitle>Records</CardTitle>
            <CardDescription>Latest finance transactions for this tenant.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Input placeholder="Search reference/description..." value={search} onChange={(e) => setSearch(e.target.value)} />
              <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as "all" | FinanceRecordStatus)}>
                <SelectTrigger>
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  {RECORD_STATUSES.map((status) => (
                    <SelectItem key={status} value={status}>
                      {status.charAt(0).toUpperCase() + status.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={typeFilter} onValueChange={(value) => setTypeFilter(value as "all" | FinanceRecordType)}>
                <SelectTrigger>
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  {RECORD_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type.charAt(0).toUpperCase() + type.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="rounded-lg border border-border overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/40">
                  <tr>
                    <th className="text-left px-3 py-2">Type</th>
                    <th className="text-left px-3 py-2">Reference</th>
                    <th className="text-left px-3 py-2">Amount</th>
                    <th className="text-left px-3 py-2">Status</th>
                    <th className="text-left px-3 py-2">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                        Loading...
                      </td>
                    </tr>
                  ) : filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                        No finance records found.
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((record) => (
                      <tr key={record.id} className="border-t border-border">
                        <td className="px-3 py-2 capitalize">{record.record_type}</td>
                        <td className="px-3 py-2">{record.reference_id || "—"}</td>
                        <td className="px-3 py-2">{toCurrency(record.amount, record.currency || summary.currency)}</td>
                        <td className="px-3 py-2">
                          <Badge variant="outline" className="capitalize">
                            {record.status || "completed"}
                          </Badge>
                        </td>
                        <td className="px-3 py-2">{record.occurred_at ? new Date(record.occurred_at).toLocaleString() : "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Wallet className="w-4 h-4" />
              Add Record
            </CardTitle>
            <CardDescription>Create a finance entry manually.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-2">
              <Label>Type</Label>
              <Select value={formType} onValueChange={(value) => setFormType(value as FinanceRecordType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RECORD_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type.charAt(0).toUpperCase() + type.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Amount</Label>
              <Input type="number" min={0} value={formAmount} onChange={(e) => setFormAmount(e.target.value)} placeholder="0.00" />
            </div>
            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={formStatus} onValueChange={(value) => setFormStatus(value as FinanceRecordStatus)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RECORD_STATUSES.map((status) => (
                    <SelectItem key={status} value={status}>
                      {status.charAt(0).toUpperCase() + status.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Reference</Label>
              <Input value={formReference} onChange={(e) => setFormReference(e.target.value)} placeholder="INV-001" />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Input value={formDescription} onChange={(e) => setFormDescription(e.target.value)} placeholder="Optional notes" />
            </div>
            <Button onClick={handleCreateRecord} disabled={creating} className="w-full">
              {creating ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              Create Record
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
