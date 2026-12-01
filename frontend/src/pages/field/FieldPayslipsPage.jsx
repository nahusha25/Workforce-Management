import React, { useEffect, useState } from 'react';
import { Wallet, ChevronDown, ChevronUp, Calendar, Receipt, Building2 } from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import { Card, EmptyState, Skeleton, StatusBadge } from '@/components/ui';

const formatINR = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function FieldPayslipsPage() {
  const [payslips, setPayslips] = useState([]);
  const [employeeInfo, setEmployeeInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState({});

  useEffect(() => {
    callMethod('workforce_management.api.payroll.get_my_payslips')
      .then((res) => {
        setPayslips(res?.payslips || []);
        setEmployeeInfo(res?.employee || null);
      })
      .catch((err) => toast.error(err.message || 'Failed to load payslips'))
      .finally(() => setLoading(false));
  }, []);

  const toggle = (name) => setExpanded((prev) => ({ ...prev, [name]: !prev[name] }));

  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">My Payslips</h1>
        <p className="text-sm text-slate-500 mt-1">
          Approved &amp; paid wage statements with local purchase reimbursements
        </p>
      </div>

      {employeeInfo?.subcontractor_name && (
        <div className="flex items-center gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm">
          <Building2 className="h-4 w-4 text-amber-600 shrink-0" />
          <span>
            Payroll settled through <strong>{employeeInfo.subcontractor_name}</strong>. Your attendance and shift
            hours below are tracked for auditability.
          </span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
      ) : payslips.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={Wallet}
            title="No payslips available yet"
            description="Your approved and paid payslips will appear here once payroll is finalized."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {payslips.map((ps) => {
            const isOpen = !!expanded[ps.name];
            return (
              <Card key={ps.name} className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggle(ps.name)}
                  className="w-full p-4 text-left flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono-num font-semibold text-indigo-600">
                        {ps.name}
                      </span>
                      <StatusBadge status={ps.status} />
                    </div>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5 font-mono-num">
                      <Calendar className="h-3.5 w-3.5" />
                      {ps.period_start} → {ps.period_end}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {ps.days_worked} days · {ps.total_hours} hrs (OT {ps.overtime_hours} hrs)
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <p className="text-[11px] text-slate-400">Net Pay</p>
                      <p className="text-base font-bold text-slate-900 font-mono-num">
                        {formatINR(ps.net_pay)}
                      </p>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 bg-slate-50/50 space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Base Pay ({ps.pay_basis})</span>
                        <span className="font-mono-num font-medium">{formatINR(ps.base_pay)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Overtime (1×)</span>
                        <span className="font-mono-num font-medium">
                          {formatINR(ps.overtime_pay)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Local Reimbursements</span>
                        <span className="font-mono-num font-medium text-amber-700">
                          {formatINR(ps.local_purchase_reimbursement)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Bonus / Deductions</span>
                        <span className="font-mono-num font-medium">
                          +{formatINR(ps.bonus)} / -{formatINR(ps.deductions)}
                        </span>
                      </div>
                    </div>

                    {ps.reimbursement_items?.length > 0 && (
                      <div className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-1.5">
                        <p className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                          <Receipt className="h-3.5 w-3.5 text-amber-600" />
                          Reimbursed Local Purchases
                        </p>
                        {ps.reimbursement_items.map((item) => (
                          <div key={item.name} className="flex justify-between text-[11px]">
                            <span className="text-slate-600">
                              {item.material_name} ({item.quantity} {item.uom})
                            </span>
                            <span className="font-mono-num font-medium text-slate-800">
                              {formatINR(item.total_cost)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {ps.remarks && (
                      <p className="text-[11px] text-slate-500 italic">Remarks: {ps.remarks}</p>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
