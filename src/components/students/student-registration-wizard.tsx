"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, GraduationCap, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { ADMISSION_STATUS_LABELS, formatINRFromPaise, paiseToRupees, rupeesToPaise } from "@/lib/format";
import type { AdmissionStatus, College, Course, Profile } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/primitives";

interface WizardProps {
  colleges: College[];
  courses: Course[];
  teamMembers: Profile[];
  currentUser: Profile;
}

const STEPS = [
  "Personal Information",
  "Academic Information",
  "Admission Details",
  "Referral & Confirm",
];

export function StudentRegistrationWizard({
  colleges,
  courses,
  teamMembers,
  currentUser,
}: WizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const [personal, setPersonal] = useState({
    full_name: "",
    date_of_birth: "",
    gender: "male",
    mobile: "",
    whatsapp_number: "",
    email: "",
    parent_name: "",
    parent_contact: "",
    address: "",
    district: "",
    state: "",
    pin_code: "",
  });

  const [academic, setAcademic] = useState({
    tenth_marks: "",
    twelfth_marks: "",
    education_board: "",
    passing_year: "2026",
    diploma_details: "",
    entrance_exam_details: "",
    previous_qualification: "",
  });

  const [includeAdmission, setIncludeAdmission] = useState(colleges.length > 0 && courses.length > 0);
  const [admission, setAdmission] = useState({
    college_id: colleges[0]?.id || "",
    course_id: courses[0]?.id || "",
    admission_type: "regular",
    academic_year: "2026-2027",
    application_ref_number: "",
    status: "new_enquiry" as AdmissionStatus,
    feeRupees: courses[0] ? String(paiseToRupees(courses[0].course_fee_paise)) : "0",
    payment_due_date: "",
    notes: "",
  });

  const [referral, setReferral] = useState({
    assigned_agent_id: currentUser.id,
    referral_source: "Direct Portal Entry",
  });

  const collegeCourses = useMemo(
    () => courses.filter((c) => c.college_id === admission.college_id),
    [courses, admission.college_id]
  );

  function handleCollegeChange(collegeId: string) {
    const firstCourse = courses.find((c) => c.college_id === collegeId);
    setAdmission((prev) => ({
      ...prev,
      college_id: collegeId,
      course_id: firstCourse?.id || "",
      feeRupees: firstCourse ? String(paiseToRupees(firstCourse.course_fee_paise)) : prev.feeRupees,
    }));
  }

  function handleCourseChange(courseId: string) {
    const selected = courses.find((c) => c.id === courseId);
    setAdmission((prev) => ({
      ...prev,
      course_id: courseId,
      feeRupees: selected ? String(paiseToRupees(selected.course_fee_paise)) : prev.feeRupees,
    }));
  }

  function nextStep() {
    if (step === 0) {
      if (!personal.full_name.trim() || personal.mobile.trim().length < 8) {
        toast.error("Please enter the student's full name and valid mobile number.");
        return;
      }
    }
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  }

  async function handleSubmit() {
    setSubmitting(true);
    try {
      const payload = {
        ...personal,
        date_of_birth: personal.date_of_birth || null,
        passing_year: academic.passing_year ? parseInt(academic.passing_year, 10) : null,
        tenth_marks: academic.tenth_marks || null,
        twelfth_marks: academic.twelfth_marks || null,
        education_board: academic.education_board || null,
        diploma_details: academic.diploma_details || null,
        entrance_exam_details: academic.entrance_exam_details || null,
        previous_qualification: academic.previous_qualification || null,
        assigned_agent_id: referral.assigned_agent_id,
        referral_source: referral.referral_source,
        admission:
          includeAdmission && admission.college_id && admission.course_id
            ? {
                college_id: admission.college_id,
                course_id: admission.course_id,
                admission_type: admission.admission_type,
                academic_year: admission.academic_year,
                application_ref_number: admission.application_ref_number || null,
                status: admission.status,
                total_amount_paise: rupeesToPaise(admission.feeRupees),
                payment_due_date: admission.payment_due_date || null,
                notes: admission.notes || null,
              }
            : undefined,
      };

      const res = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to register student");
        return;
      }

      toast.success(`Student registered (${data.student.student_code})`);
      router.push(`/students/${data.student.id}`);
      router.refresh();
    } catch {
      toast.error("Network error during registration");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Stepper */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => idx <= step && setStep(idx)}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-all cursor-pointer ${
              idx === step
                ? "border-accent bg-accent/10 text-accent"
                : idx < step
                ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "border-border bg-card text-muted-foreground"
            }`}
          >
            <span className="h-6 w-6 rounded-full border flex items-center justify-center shrink-0 text-[11px] font-bold">
              {idx < step ? <Check className="h-3.5 w-3.5" /> : idx + 1}
            </span>
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{STEPS[step]}</CardTitle>
          <CardDescription>
            Step {step + 1} of {STEPS.length} • Registered by {currentUser.full_name} (
            {currentUser.user_code})
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {step === 0 && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>Full Name *</Label>
                <Input
                  required
                  value={personal.full_name}
                  onChange={(e) => setPersonal({ ...personal, full_name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Mobile Number *</Label>
                <Input
                  required
                  value={personal.mobile}
                  onChange={(e) => setPersonal({ ...personal, mobile: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>WhatsApp Number</Label>
                <Input
                  value={personal.whatsapp_number}
                  onChange={(e) => setPersonal({ ...personal, whatsapp_number: e.target.value })}
                  placeholder="Defaults to mobile"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Email Address</Label>
                <Input
                  type="email"
                  value={personal.email}
                  onChange={(e) => setPersonal({ ...personal, email: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Date of Birth</Label>
                <Input
                  type="date"
                  value={personal.date_of_birth}
                  onChange={(e) => setPersonal({ ...personal, date_of_birth: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Gender</Label>
                <Select
                  value={personal.gender}
                  onChange={(e) => setPersonal({ ...personal, gender: e.target.value })}
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                  <option value="prefer_not_to_say">Prefer not to say</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Parent / Guardian Name</Label>
                <Input
                  value={personal.parent_name}
                  onChange={(e) => setPersonal({ ...personal, parent_name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Parent Contact</Label>
                <Input
                  value={personal.parent_contact}
                  onChange={(e) => setPersonal({ ...personal, parent_contact: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>PIN Code</Label>
                <Input
                  value={personal.pin_code}
                  onChange={(e) => setPersonal({ ...personal, pin_code: e.target.value })}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                <Label>District</Label>
                <Input
                  value={personal.district}
                  onChange={(e) => setPersonal({ ...personal, district: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>State</Label>
                <Input
                  value={personal.state}
                  onChange={(e) => setPersonal({ ...personal, state: e.target.value })}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                <Label>Full Address</Label>
                <Input
                  value={personal.address}
                  onChange={(e) => setPersonal({ ...personal, address: e.target.value })}
                />
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>10th Standard Marks / %</Label>
                <Input
                  placeholder="e.g., 91%"
                  value={academic.tenth_marks}
                  onChange={(e) => setAcademic({ ...academic, tenth_marks: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>12th Standard Marks / %</Label>
                <Input
                  placeholder="e.g., 88%"
                  value={academic.twelfth_marks}
                  onChange={(e) => setAcademic({ ...academic, twelfth_marks: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Education Board</Label>
                <Input
                  placeholder="CBSE / State Board / ICSE"
                  value={academic.education_board}
                  onChange={(e) => setAcademic({ ...academic, education_board: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Passing Year</Label>
                <Input
                  type="number"
                  value={academic.passing_year}
                  onChange={(e) => setAcademic({ ...academic, passing_year: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Previous Qualification</Label>
                <Input
                  placeholder="12th Science / Diploma / UG"
                  value={academic.previous_qualification}
                  onChange={(e) =>
                    setAcademic({ ...academic, previous_qualification: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Entrance Exam Details</Label>
                <Input
                  placeholder="JEE / NEET / KCET / Score"
                  value={academic.entrance_exam_details}
                  onChange={(e) =>
                    setAcademic({ ...academic, entrance_exam_details: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                <Label>Diploma Details (if applicable)</Label>
                <Input
                  value={academic.diploma_details}
                  onChange={(e) => setAcademic({ ...academic, diploma_details: e.target.value })}
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              {colleges.length === 0 ? (
                <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                  No active colleges configured yet. You can still register the student now and
                  create their admission later once colleges and courses are added.
                </div>
              ) : (
                <>
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={includeAdmission}
                      onChange={(e) => setIncludeAdmission(e.target.checked)}
                    />
                    Create admission application right now
                  </label>
                  {includeAdmission && (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label>College</Label>
                        <Select
                          value={admission.college_id}
                          onChange={(e) => handleCollegeChange(e.target.value)}
                        >
                          {colleges.map((col) => (
                            <option key={col.id} value={col.id}>
                              {col.name}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Course</Label>
                        <Select
                          value={admission.course_id}
                          onChange={(e) => handleCourseChange(e.target.value)}
                        >
                          {collegeCourses.length === 0 ? (
                            <option value="">No courses for this college</option>
                          ) : (
                            collegeCourses.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} ({formatINRFromPaise(c.course_fee_paise)})
                              </option>
                            ))
                          )}
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Total Admission Amount (₹)</Label>
                        <Input
                          type="number"
                          min={0}
                          value={admission.feeRupees}
                          onChange={(e) =>
                            setAdmission({ ...admission, feeRupees: e.target.value })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Admission Type</Label>
                        <Select
                          value={admission.admission_type}
                          onChange={(e) =>
                            setAdmission({ ...admission, admission_type: e.target.value })
                          }
                        >
                          <option value="regular">Regular</option>
                          <option value="management">Management</option>
                          <option value="nri">NRI / Lateral</option>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Academic Year</Label>
                        <Input
                          value={admission.academic_year}
                          onChange={(e) =>
                            setAdmission({ ...admission, academic_year: e.target.value })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Initial Status</Label>
                        <Select
                          value={admission.status}
                          onChange={(e) =>
                            setAdmission({
                              ...admission,
                              status: e.target.value as AdmissionStatus,
                            })
                          }
                        >
                          {Object.entries(ADMISSION_STATUS_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Payment Due Date</Label>
                        <Input
                          type="date"
                          value={admission.payment_due_date}
                          onChange={(e) =>
                            setAdmission({ ...admission, payment_due_date: e.target.value })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Application Ref Number</Label>
                        <Input
                          value={admission.application_ref_number}
                          onChange={(e) =>
                            setAdmission({ ...admission, application_ref_number: e.target.value })
                          }
                        />
                      </div>
                      <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                        <Label>Notes</Label>
                        <Textarea
                          value={admission.notes}
                          onChange={(e) => setAdmission({ ...admission, notes: e.target.value })}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Assigned Admission Agent / Owner</Label>
                  <Select
                    value={referral.assigned_agent_id}
                    onChange={(e) =>
                      setReferral({ ...referral, assigned_agent_id: e.target.value })
                    }
                  >
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name} ({m.user_code})
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Referral Source</Label>
                  <Input
                    value={referral.referral_source}
                    onChange={(e) => setReferral({ ...referral, referral_source: e.target.value })}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-border bg-secondary/40 p-4 space-y-2 text-sm">
                <p className="font-heading font-semibold flex items-center gap-2">
                  <GraduationCap className="h-4 w-4 text-accent" /> Summary
                </p>
                <p>
                  <strong>Student:</strong> {personal.full_name} • {personal.mobile}
                </p>
                <p>
                  <strong>Original Referral Owner (Immutable):</strong> {currentUser.full_name} (
                  {currentUser.user_code})
                </p>
                {includeAdmission && admission.college_id && admission.course_id && (
                  <p>
                    <strong>Admission Fee:</strong>{" "}
                    {formatINRFromPaise(rupeesToPaise(admission.feeRupees))} • Status:{" "}
                    {ADMISSION_STATUS_LABELS[admission.status]}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              <ChevronLeft className="h-4 w-4" /> Previous
            </Button>

            {step < STEPS.length - 1 ? (
              <Button type="button" variant="accent" onClick={nextStep}>
                Next <ChevronRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button type="button" variant="accent" onClick={handleSubmit} disabled={submitting}>
                <UserPlus className="h-4 w-4" />
                {submitting ? "Registering..." : "Register Student"}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
