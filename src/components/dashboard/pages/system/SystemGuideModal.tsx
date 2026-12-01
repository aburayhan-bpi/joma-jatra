"use client";

import CustomButton from "@/components/shared/CustomButton";
import CustomModal from "@/components/shared/CustomModal";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Lock,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";

interface SystemGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Admin-only Bangla & Technical Reference Guide Modal inside /dashboard/system.
 * Explains Snapshots, Export DB, SHA-256, EJSON, Encryption, Dry-Run Restore & Cron Policy.
 */
export default function SystemGuideModal({
  isOpen,
  onClose,
}: SystemGuideModalProps) {
  return (
    <CustomModal
      isOpen={isOpen}
      onClose={onClose}
      title="System & Backups ব্যবহার নির্দেশিকা"
      subtitle="Snapshot, Export DB, SHA-256, Dry-Run Atomic Restore এবং Auto-Cron-এর সহজ বাংলা গাইড"
      className="max-w-3xl"
    >
      {isOpen && (
        <div className="space-y-4 text-xs">
          <div className="max-h-[70vh] overflow-y-auto pr-1 space-y-4">
            {/* Section 1: Snapshot vs Export DB */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3.5 rounded border border-[#cce3d8] bg-[#e9f4ef]/60 space-y-1.5">
                <p className="font-semibold text-[#046c4e] flex items-center gap-1.5">
                  <DatabaseBackup className="w-4 h-4 shrink-0" />
                  Create Snapshot (অ্যাপের ভেতরে Save Point)
                </p>
                <p className="text-[#072a1f]/85 leading-relaxed">
                  ফোনের বা কম্পিউটারের ভেতরের <strong>Restore Point</strong>-এর
                  মতো। পুরো ৯টি কালেকশন gzip কমপ্রেস হয়ে MongoDB-তে সেভ থাকে
                  (যেমন ৯১ KB কমে মাত্র ~৭ KB)। বড় কোনো পরিবর্তনের আগে সেভ করে
                  রাখলে ভুল হলে <strong>১-ক্লিকে Recover</strong> করতে পারবেন।
                </p>
              </div>

              <div className="p-3.5 rounded border border-border bg-muted/35 space-y-1.5">
                <p className="font-semibold text-foreground flex items-center gap-1.5">
                  <Download className="w-4 h-4 text-primary shrink-0" />
                  Export DB (পিসি বা Google Drive-এ ফাইল)
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  পুরো ডাটাবেসটা <strong>পেনড্রাইভ বা Google Drive</strong>-এ
                  ডাউনলোড করে রাখা। কখনো MongoDB সার্ভার বা ক্লাস্টার বদলালেও
                  এই ফাইল দিয়ে{" "}
                  <strong>Import &amp; Restore</strong> করে সবকিছু হুবহু আগের
                  অবস্থায় ফিরিয়ে আনতে পারবেন।
                </p>
              </div>
            </div>

            {/* Section 2: SHA-256 & BSON EJSON */}
            <div className="p-3.5 rounded border border-border bg-card space-y-2">
              <p className="font-semibold text-foreground flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                SHA-256 Checksum ও BSON EJSON কেন জরুরি?
              </p>
              <ul className="space-y-1.5 text-muted-foreground list-disc list-inside leading-relaxed">
                <li>
                  <strong className="text-foreground">SHA-256 Checksum:</strong>{" "}
                  এটি ব্যাকআপ ফাইলের ডিজিটাল সীলমোহর। ধরুন ব্যাকআপে আফিফের জমা{" "}
                  <span className="font-money font-semibold text-foreground">
                    ৳500
                  </span>{" "}
                  ছিল — কেউ হাতে এডিট করে{" "}
                  <span className="font-money font-semibold text-foreground">
                    ৳50,000
                  </span>{" "}
                  বানালে বা ফাইল করাপ্ট হলে রিস্টোরের আগেই সিস্টেম{" "}
                  <strong>Checksum Error</strong> দেখিয়ে তা আটকে দেবে।
                </li>
                <li>
                  <strong className="text-foreground">
                    BSON Extended JSON ($oid / $date):
                  </strong>{" "}
                  সাধারণ JSON-এ তারিখ ও আইডি টেক্সট হয়ে যায়। EJSON সেগুলোকে আসল
                  MongoDB টাইপে ধরে রাখে — তাই রিস্টোর করলে বা MongoDB
                  Compass-এ ইমপোর্ট করলে সব হিসাব ১০০% নির্ভুল থাকে।
                </li>
              </ul>
            </div>

            {/* Section 3: Export Options */}
            <div className="p-3.5 rounded border border-border bg-muted/25 space-y-2">
              <p className="font-semibold text-foreground flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-primary shrink-0" />
                Export DB-এর অপশনগুলোর মানে
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-muted-foreground">
                <div className="p-2.5 rounded border border-border bg-card space-y-1">
                  <p className="font-semibold text-foreground">
                    Full Recovery Mode (ডিফল্ট অন)
                  </p>
                  <p className="leading-relaxed">
                    টিক রাখলে সবার লগইন পাসওয়ার্ড হ্যাশ ও প্রাইভেট গোল সেভ হয়,
                    ফলে রিস্টোরের পর সবাই আগের পাসওয়ার্ডেই ঢুকতে পারবে (Admin
                    পাসওয়ার্ড যাচাই লাগবে)। আনটিক করলে শুধু অডিট কপি নামবে।
                  </p>
                </div>
                <div className="p-2.5 rounded border border-border bg-card space-y-1">
                  <p className="font-semibold text-foreground">
                    .json.gz ও AES-256 Passphrase
                  </p>
                  <p className="leading-relaxed">
                    <strong>.json.gz</strong> ফাইল ১০ গুণ ছোট করে। আর Google
                    Drive/Telegram-এ রাখলে{" "}
                    <strong>AES-256 Passphrase</strong> দিলে কেউ পাসফ্রেজ
                    ছাড়া ফাইল খুলতে পারবে না। (পাসফ্রেজ ভুলে গেলে রিকভার করা
                    যাবে না!)
                  </p>
                </div>
              </div>
            </div>

            {/* Section 4: 2-Step Restore & Pre-Restore */}
            <div className="p-3.5 rounded border border-border bg-card space-y-2">
              <p className="font-semibold text-foreground flex items-center gap-1.5">
                <RotateCcw className="w-4 h-4 text-primary shrink-0" />
                ২-ধাপের নিরাপদ Import &amp; Restore কীভাবে কাজ করে?
              </p>
              <ol className="space-y-1.5 text-muted-foreground list-decimal list-inside leading-relaxed">
                <li>
                  <strong className="text-foreground">
                    Step 1 — Dry-Run Preview:
                  </strong>{" "}
                  ফাইল আপলোড বা <em>Recover</em> চাপলেই ডেটা মুছবে না। প্রথমে
                  সিস্টেম SHA-256 চেক করে টেবিলে দেখাবে{" "}
                  <strong>Current Live</strong> বনাম{" "}
                  <strong>In Backup</strong> (যেমন লাইভে ০টি ডিপোজিট, ব্যাকআপে
                  ৬টি) — দেখে নিশ্চিত হতে পারবেন।
                </li>
                <li>
                  <strong className="text-foreground">
                    Step 2 — Pre-Restore Snapshot + Atomic Transaction:
                  </strong>{" "}
                  <em>Pre-Restore safety snapshot</em> টিক রাখলে রিস্টোরের ঠিক ১
                  সেকেন্ড আগে বর্তমান অবস্থার একটা ব্যাকআপ অটো নিয়ে রাখবে। এরপর{" "}
                  <strong>Admin Password + RESTORE</strong> দিলে MongoDB
                  Transaction-এ পুরো ডেটা একসাথে আপডেট হবে (এরর হলে অটো
                  রোলব্যাক)।
                </li>
              </ol>
            </div>

            {/* Section 5: Auto Cron + Playbook Table */}
            <div className="p-3.5 rounded border border-amber-200/80 bg-amber-50/45 space-y-2">
              <p className="font-semibold text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                দৈনিক Auto-Backup ও `CRON_SECRET` সেটআপ
              </p>
              <p className="text-amber-950/85 leading-relaxed">
                প্রতিদিন রাত <strong>০৩:০০ AM (BDT)</strong>-এ অটো ব্যাকআপ
                চালাতে Vercel Environment Variables ও লোকাল{" "}
                <code className="font-mono">.env</code>-এ{" "}
                <code className="font-mono font-semibold">CRON_SECRET</code>{" "}
                সেট থাকতে হবে। আর <strong>Email Off-Site Copy Automatically</strong>{" "}
                অন করে রাখলে রোজ রাতে ব্যাকআপ আপনার Admin Gmail-এও পৌঁছে যাবে
                (এবং আপনার বানানো <strong>MANUAL</strong> স্ন্যাপশট কখনো
                অটো-ডিলিট হবে না)।
              </p>
            </div>

            {/* Quick Playbook */}
            <div className="border border-border rounded-md overflow-hidden">
              <div className="bg-muted/60 px-3.5 py-2 border-b border-border font-semibold text-foreground flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-primary" />
                এক নজরে কখন কোনটা করবেন?
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/30 text-left text-[11px] uppercase tracking-wide text-muted-foreground border-b border-border">
                    <tr>
                      <th className="px-3.5 py-2">পরিস্থিতি</th>
                      <th className="px-3.5 py-2">করণীয়</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    <tr>
                      <td className="px-3.5 py-2 font-medium text-foreground">
                        রিলিজ বা রিসেটের আগে সেফটি রাখতে
                      </td>
                      <td className="px-3.5 py-2 text-muted-foreground">
                        <strong className="text-foreground">Create Snapshot</strong>{" "}
                        + <strong className="text-foreground">Export DB</strong>{" "}
                        (Full Recovery অন রেখে পিসিতে সেভ)
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 font-medium text-foreground">
                        ভুল করে ডেটা মুছে বা নষ্ট হয়ে গেলে
                      </td>
                      <td className="px-3.5 py-2 text-muted-foreground">
                        নিচের টেবিল থেকে সর্বশেষ স্ন্যাপশটে{" "}
                        <strong className="text-foreground">Recover</strong> →
                        Dry-Run দেখে পাসওয়ার্ড + <code className="font-mono">RESTORE</code>
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 font-medium text-foreground">
                        নতুন MongoDB ক্লাস্টারে সাইট নিলে
                      </td>
                      <td className="px-3.5 py-2 text-muted-foreground">
                        পুরোনো থেকে <strong className="text-foreground">Export DB</strong>{" "}
                        → নতুন ক্লাস্টার সেট করে{" "}
                        <strong className="text-foreground">Import &amp; Restore</strong>
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 font-medium text-foreground">
                        কোনো সদস্য/Cashier-এর পাসওয়ার্ড রিসেট
                      </td>
                      <td className="px-3.5 py-2 text-muted-foreground">
                        <strong>Members</strong> পেজে ওই ইউজারের পাশে{" "}
                        <strong className="text-foreground">🔑 আইকনে</strong>{" "}
                        ক্লিক করে নতুন পাসওয়ার্ড দিন
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 font-medium text-foreground">
                        কোনো সদস্যের লগইন ইমেইল ভুল বা বদলালে
                      </td>
                      <td className="px-3.5 py-2 text-muted-foreground">
                        <strong>Members</strong> পেজে ওই ইউজারের{" "}
                        <strong className="text-foreground">Edit (পেন্সিল)</strong>{" "}
                        থেকে নতুন ইমেইল দিন (সব সেশন রিভোক হবে ও পুরোনো-নতুন দুই
                        ইমেইলেই নোটিশ যাবে)
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-border">
            <span className="inline-flex items-center gap-1 text-[11px] text-[#046c4e] font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              শুধুমাত্র Admin-এর জন্য দৃশ্যমান
            </span>
            <CustomButton
              type="button"
              btnText="বুঝেছি, বন্ধ করুন"
              onClick={onClose}
              className="h-9 px-4 bg-primary text-primary-foreground hover:bg-brand-dark cursor-pointer text-xs"
            />
          </div>
        </div>
      )}
    </CustomModal>
  );
}
