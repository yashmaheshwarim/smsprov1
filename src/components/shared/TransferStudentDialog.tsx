import { useEffect, useMemo, useState } from "react";
import { Loader2, ArrowRightCircle, RefreshCw } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/lib/supabase";
import { toast } from "@/hooks/use-toast";
import {
  academicYearStart,
  getAcademicYearOptions,
  getNextAcademicYear,
  normalizeAcademicYear,
} from "@/lib/academic-year";
import { generateUniqueEnrollmentNo, isEnrollmentNoTaken } from "@/lib/enrollment";

interface TransferStudentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  student: { id: string; name?: string; academic_year?: string | null; enrollment_no?: string | null; batch_id?: string | null } | null;
  instId: string;
  onTransferred?: (newStudentId: string) => void;
}

/**
 * Transfer a student from one academic year to a new academic year.
 *
 * This creates a new student record for the target academic year with all
 * details copied from the old record. The old academic year record (and its
 * fees) is never modified. Fee setup for the new year can be done here in
 * advance, or later from the Fees pages after selecting the new year.
 */
export function TransferStudentDialog({ open, onOpenChange, student, instId, onTransferred }: TransferStudentDialogProps) {
  const [batches, setBatches] = useState<{ id: string; name: string }[]>([]);
  const [yearFees, setYearFees] = useState<any[]>([]);
  const [loadingFees, setLoadingFees] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [generatingEnrollment, setGeneratingEnrollment] = useState(false);

  const sourceYear = normalizeAcademicYear(student?.academic_year);
  const yearOptions = useMemo(
    () =>
      getAcademicYearOptions(sourceYear, 0, 3).filter(
        (y) => academicYearStart(y) > academicYearStart(sourceYear)
      ),
    [sourceYear]
  );

  const [targetYear, setTargetYear] = useState(getNextAcademicYear(sourceYear));
  const [targetBatchId, setTargetBatchId] = useState("");
  const [newEnrollmentNo, setNewEnrollmentNo] = useState("");
  const [setupFees, setSetupFees] = useState(true);
  const [selectedBatchFeeId, setSelectedBatchFeeId] = useState("");
  const [originalFee, setOriginalFee] = useState("");
  const [discountAmount, setDiscountAmount] = useState("");
  const [discountReason, setDiscountReason] = useState("");

  // Reset form whenever the dialog opens for a student
  useEffect(() => {
    if (!open || !student) return;
    const srcYear = normalizeAcademicYear(student.academic_year);
    const nextYear = getNextAcademicYear(srcYear);
    setTargetYear(nextYear);
    setTargetBatchId(student.batch_id || "");
    setSetupFees(true);
    setSelectedBatchFeeId("");
    setOriginalFee("");
    setDiscountAmount("");
    setDiscountReason("");
  }, [open, student?.id]);

  // Auto-generate a unique enrollment number for the new academic year
  useEffect(() => {
    if (!open || !student || !targetYear) return;
    let cancelled = false;
    setGeneratingEnrollment(true);
    setNewEnrollmentNo("");
    generateUniqueEnrollmentNo(supabase, targetYear)
      .then((no) => {
        if (!cancelled) setNewEnrollmentNo(no);
      })
      .catch((err) => {
        console.error("Could not generate enrollment number:", err);
      })
      .finally(() => {
        if (!cancelled) setGeneratingEnrollment(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, student?.id, targetYear]);

  const handleRegenerateEnrollment = async () => {
    if (!targetYear) return;
    setGeneratingEnrollment(true);
    try {
      setNewEnrollmentNo(await generateUniqueEnrollmentNo(supabase, targetYear));
    } catch (error: any) {
      toast({ title: "Error", description: error.message || "Could not generate enrollment number.", variant: "destructive" });
    } finally {
      setGeneratingEnrollment(false);
    }
  };

  useEffect(() => {
    if (!open || !instId) return;
    supabase
      .from("batches")
      .select("id, name")
      .eq("institute_id", instId)
      .order("name", { ascending: true })
      .then(({ data }) => setBatches(data || []));
  }, [open, instId]);

  // Load batch fee structures already created for the target academic year
  useEffect(() => {
    if (!open || !instId || !targetYear) return;
    setLoadingFees(true);
    supabase
      .from("batch_fees")
      .select("id, batch_id, title, total_fees, academic_year, status")
      .eq("institute_id", instId)
      .eq("academic_year", targetYear)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (error) {
          console.error("Could not load new-year batch fees:", error);
          setYearFees([]);
        } else {
          setYearFees(data || []);
        }
        setLoadingFees(false);
      });
  }, [open, instId, targetYear]);

  // Prefer a fee structure for the selected batch
  const eligibleFees = useMemo(() => {
    if (!targetBatchId) return yearFees;
    const matching = yearFees.filter((f) => f.batch_id === targetBatchId);
    return matching.length > 0 ? matching : yearFees;
  }, [yearFees, targetBatchId]);

  const batchName = (id: string) => batches.find((b) => b.id === id)?.name || "Unknown Batch";

  const handleBatchFeeSelect = (feeId: string) => {
    setSelectedBatchFeeId(feeId);
    const bf = yearFees.find((f) => f.id === feeId);
    if (bf) {
      setOriginalFee(String(Number(bf.total_fees || 0)));
      setDiscountAmount("");
      setDiscountReason("");
    }
  };

  const handleTransfer = async () => {
    if (!student) return;
    if (!targetYear) {
      toast({ title: "Error", description: "Select the new academic year.", variant: "destructive" });
      return;
    }
    if (academicYearStart(targetYear) <= academicYearStart(sourceYear)) {
      toast({ title: "Error", description: "The new academic year must be after the current academic year.", variant: "destructive" });
      return;
    }
    if (!targetBatchId) {
      toast({ title: "Error", description: "Select a batch for the new academic year.", variant: "destructive" });
      return;
    }
    if (generatingEnrollment || !newEnrollmentNo.trim()) {
      toast({ title: "Error", description: "Wait for the new enrollment number to be generated.", variant: "destructive" });
      return;
    }
    if (setupFees && !selectedBatchFeeId) {
      toast({ title: "Error", description: "Select a fee structure for the new academic year, or turn off fee setup.", variant: "destructive" });
      return;
    }

    setSubmitting(true);
    try {
      // 1. Read the full source record (all details)
      const { data: source, error: srcErr } = await supabase
        .from("students")
        .select("*")
        .eq("id", student.id)
        .single();
      if (srcErr || !source) throw srcErr || new Error("Student record not found.");

      // Copy all detail columns. Do NOT update the source record in any way.
      const {
        id: _oldId,
        created_at: _createdAt,
        updated_at: _updatedAt,
        academic_year: _oldYear,
        previous_student_id: _prev,
        batch_id: _oldBatchId,
        batch_name: _oldBatchName,
        enrollment_no: _oldEnrollmentNo,
        suspended_until: _suspended,
        login_id: _loginId,
        login_password: _loginPassword,
        user_id: _userId,
        ...copiedDetails
      } = source as Record<string, any>;

      const selectedBatch = batches.find((b) => b.id === targetBatchId);

      // Make sure the enrollment number is not used by another student
      let enrollmentToUse = newEnrollmentNo.trim();
      if (await isEnrollmentNoTaken(supabase, enrollmentToUse)) {
        enrollmentToUse = await generateUniqueEnrollmentNo(supabase, targetYear);
        setNewEnrollmentNo(enrollmentToUse);
      }

      const { data: newStudent, error: insertErr } = await supabase
        .from("students")
        .insert([{
          ...copiedDetails,
          institute_id: instId,
          name: source.name,
          batch_id: targetBatchId,
          batch_name: selectedBatch?.name || null,
          enrollment_no: enrollmentToUse,
          academic_year: targetYear,
          previous_student_id: source.id,
          status: "active",
          suspended_until: null,
          login_id: null,
          login_password: null,
          user_id: null,
        }])
        .select()
        .single();

      if (insertErr) throw insertErr;

      // 2. Optionally create the fee record for the new academic year in advance
      if (setupFees && selectedBatchFeeId) {
        const original = parseFloat(originalFee || "0");
        const discount = parseFloat(discountAmount || "0") || 0;
        const finalFee = Math.max(0, original - discount);
        const { error: feeErr } = await supabase.from("student_fees").insert([{
          institute_id: instId,
          student_id: newStudent.id,
          batch_fee_id: selectedBatchFeeId,
          academic_year: targetYear,
          original_fee: original,
          discounted_fees: finalFee,
          final_fee: finalFee,
          paid_fees: 0,
          discount_amount: discount,
          discount_reason: discountReason || null,
          status: "pending",
        }]);
        if (feeErr) {
          // Roll back the new student row so no half-transferred record remains
          await supabase.from("students").delete().eq("id", newStudent.id);
          throw feeErr;
        }
      }

      toast({
        title: "Student Transferred",
        description: `${source.name} was transferred to ${targetYear}. The old academic year record was not changed.`,
      });
      onTransferred?.(newStudent.id);
      onOpenChange(false);
    } catch (error: any) {
      console.error("Transfer failed:", error);
      toast({ title: "Transfer Failed", description: error.message || "Could not transfer student.", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  if (!student) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowRightCircle className="w-5 h-5 text-primary" />
            Transfer to New Academic Year
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="rounded-lg bg-secondary/40 border border-border/50 p-3 text-sm">
            <p>
              <span className="font-medium text-foreground">{student.name}</span>
              {" "}will be copied to a new record for the selected academic year.
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Current year: <span className="font-medium">{sourceYear}</span>. The old academic year record and its fees will not change.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">New Academic Year</label>
              <Select value={targetYear} onValueChange={setTargetYear}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(yearOptions.length > 0 ? yearOptions : [getNextAcademicYear(sourceYear)]).map((y) => (
                    <SelectItem key={y} value={y}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">New Batch</label>
              <Select value={targetBatchId} onValueChange={setTargetBatchId}>
                <SelectTrigger><SelectValue placeholder="Select batch" /></SelectTrigger>
                <SelectContent>
                  {batches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Enrollment Number for New Year</label>
            <div className="flex items-center gap-2">
              <Input
                value={newEnrollmentNo}
                readOnly
                placeholder={generatingEnrollment ? "Generating..." : "Auto-generated"}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={handleRegenerateEnrollment}
                disabled={generatingEnrollment || submitting}
                title="Generate another enrollment number"
              >
                <RefreshCw className={`w-4 h-4 ${generatingEnrollment ? "animate-spin" : ""}`} />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Generated automatically and unique for this student in the new academic year.
            </p>
          </div>

          <div className="rounded-lg border border-border/60 p-3 space-y-3">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={setupFees}
                onChange={(e) => setSetupFees(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <span className="text-sm">
                <span className="font-medium">Set up fees for the new academic year now</span>
                <span className="block text-xs text-muted-foreground">Create the student's fee record for {targetYear} in advance.</span>
              </span>
            </label>

            {setupFees && (
              <>
                {loadingFees ? (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="w-3 h-3 animate-spin" /> Loading fee structures for {targetYear}...
                  </div>
                ) : eligibleFees.length === 0 ? (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    No fee structure exists for {targetYear} yet. Create one in Batch Fees (select {targetYear} there), then transfer or assign the fee later.
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium">Fee Structure ({targetYear})</label>
                      <Select value={selectedBatchFeeId} onValueChange={handleBatchFeeSelect}>
                        <SelectTrigger><SelectValue placeholder="Select fee structure" /></SelectTrigger>
                        <SelectContent>
                          {eligibleFees.map((f: any) => (
                            <SelectItem key={f.id} value={f.id}>
                              {f.title} · {batchName(f.batch_id)} · ₹{Number(f.total_fees).toLocaleString("en-IN")}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-sm font-medium">Original Fee</label>
                        <Input type="number" value={originalFee} onChange={(e) => setOriginalFee(e.target.value)} placeholder="0" />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-sm font-medium">Discount (Optional)</label>
                        <Input type="number" min={0} value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} placeholder="0" />
                      </div>
                    </div>
                    {parseFloat(discountAmount || "0") > 0 && (
                      <div className="space-y-1.5">
                        <label className="text-sm font-medium">Discount Reason</label>
                        <Input value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} placeholder="e.g. Sibling discount" />
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button onClick={handleTransfer} disabled={submitting}>
            {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <ArrowRightCircle className="w-4 h-4 mr-2" />}
            Transfer Student
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
