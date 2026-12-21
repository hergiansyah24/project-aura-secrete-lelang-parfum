"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { computeClientCommitment } from "@/lib/client-crypto";
import {
  ShieldCheck,
  ShieldAlert,
  Upload,
  FileJson,
  KeyRound,
  CheckCircle2,
  XCircle,
  Search,
  RefreshCw,
  ArrowLeft,
} from "lucide-react";

interface PublicKeyEntry {
  keyId: string;
  algorithm: string;
  purpose: string;
  status: "ACTIVE" | "ROTATED" | "REVOKED";
  publicKeyPem: string;
  fingerprintSha256: string;
  createdAt: string;
  rotatedAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
}

interface ParsedCertificateView {
  kind: "AUCTION_SETTLEMENT" | "BID_COMMIT_RECEIPT";
  domain: string;
  keyId: string;
  signature: string;
  payload: unknown;
  canonicalPayload?: string;
  auctionTitle?: string;
  auctionId?: number;
  winnerUsername?: string;
  winningBidAmount?: number | null;
  winningBidHash?: string | null;
  revealedNonce?: string | null;
  settledAt?: string | null;
}

interface VerificationOutcome {
  verdict: "VALID" | "DITOLAK";
  reasonCode: string;
  summary: string;
  keyId: string;
  keyStatus?: string;
  algorithm?: string;
  fingerprintSha256?: string;
  revokedAt?: string | null;
  revocationReason?: string | null;
  sha256Match?: boolean | null;
  recomputedHash?: string | null;
  details?: ParsedCertificateView;
}

function extractCertificateForVerify(raw: unknown): ParsedCertificateView | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const obj = raw as Record<string, unknown>;

  // Format 1: Winner Settlement Certificate (/api/auctions/[id]/certificate)
  if (obj.settlement && typeof obj.settlement === "object") {
    const settlement = obj.settlement as Record<string, unknown>;
    const auction = (obj.auction as Record<string, unknown> | undefined) ?? {};
    const winner = (obj.winner as Record<string, unknown> | undefined) ?? {};

    if (
      typeof settlement.keyId === "string" &&
      typeof settlement.signature === "string" &&
      (settlement.payload !== undefined ||
        typeof settlement.canonicalPayload === "string")
    ) {
      return {
        kind: "AUCTION_SETTLEMENT",
        domain:
          typeof obj.domain === "string" ? obj.domain : "AUCTION_SETTLEMENT",
        keyId: settlement.keyId,
        signature: settlement.signature,
        payload: settlement.payload,
        canonicalPayload:
          typeof settlement.canonicalPayload === "string"
            ? settlement.canonicalPayload
            : undefined,
        auctionTitle:
          typeof auction.title === "string" ? auction.title : undefined,
        auctionId: typeof auction.id === "number" ? auction.id : undefined,
        winnerUsername:
          typeof winner.username === "string" ? winner.username : undefined,
        winningBidAmount:
          typeof winner.winningBidAmount === "number"
            ? winner.winningBidAmount
            : null,
        winningBidHash:
          typeof winner.winningBidHash === "string"
            ? winner.winningBidHash
            : null,
        revealedNonce:
          typeof winner.revealedNonce === "string"
            ? winner.revealedNonce
            : null,
        settledAt:
          typeof settlement.settledAt === "string"
            ? settlement.settledAt
            : null,
      };
    }
  }

  // Format 2: Bid Commit Signed Receipt (CommitBidModal .json download)
  const receiptSource =
    obj.signedReceipt && typeof obj.signedReceipt === "object"
      ? (obj.signedReceipt as Record<string, unknown>)
      : obj.receipt &&
          typeof obj.receipt === "object" &&
          (obj.receipt as Record<string, unknown>).signedReceipt &&
          typeof (obj.receipt as Record<string, unknown>).signedReceipt ===
            "object"
        ? ((obj.receipt as Record<string, unknown>).signedReceipt as Record<
            string,
            unknown
          >)
        : null;

  if (
    receiptSource &&
    typeof receiptSource.keyId === "string" &&
    typeof receiptSource.signature === "string" &&
    (receiptSource.payload !== undefined ||
      typeof receiptSource.canonicalPayload === "string")
  ) {
    const outerReceipt = (obj.receipt as Record<string, unknown> | undefined) ?? {};
    return {
      kind: "BID_COMMIT_RECEIPT",
      domain:
        typeof receiptSource.domain === "string"
          ? receiptSource.domain
          : "BID_COMMIT_RECEIPT",
      keyId: receiptSource.keyId,
      signature: receiptSource.signature,
      payload: receiptSource.payload,
      canonicalPayload:
        typeof receiptSource.canonicalPayload === "string"
          ? receiptSource.canonicalPayload
          : undefined,
      auctionTitle:
        typeof outerReceipt.auctionTitle === "string"
          ? outerReceipt.auctionTitle
          : undefined,
      auctionId:
        typeof outerReceipt.auctionId === "number"
          ? outerReceipt.auctionId
          : undefined,
      winningBidHash:
        typeof outerReceipt.commitmentHash === "string"
          ? outerReceipt.commitmentHash
          : null,
    };
  }

  return null;
}

export default function VerifyCertificatePage() {
  const [jsonInput, setJsonInput] = useState("");
  const [auctionIdInput, setAuctionIdInput] = useState("");
  const [loadingCert, setLoadingCert] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<VerificationOutcome | null>(null);
  const [publicKeys, setPublicKeys] = useState<PublicKeyEntry[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(true);

  const loadPublicKeys = async () => {
    try {
      setLoadingKeys(true);
      const res = await fetch("/api/crypto/public-keys");
      if (res.ok) {
        const data = await res.json();
        setPublicKeys(data.keys || []);
      }
    } catch {
      // Non-blocking for verifier UI
    } finally {
      setLoadingKeys(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPublicKeys();
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setLoadError(null);
    setOutcome(null);
    try {
      const text = await file.text();
      setJsonInput(text);
    } catch {
      setLoadError("Gagal membaca file JSON yang diunggah.");
    }
  };

  const handleFetchByAuctionId = async () => {
    const numericId = Number(auctionIdInput.trim());
    if (!Number.isSafeInteger(numericId) || numericId <= 0) {
      setLoadError("Masukkan ID lelang berupa angka bulat positif.");
      return;
    }

    setLoadingCert(true);
    setLoadError(null);
    setOutcome(null);
    try {
      const res = await fetch(`/api/auctions/${numericId}/certificate`);
      const text = await res.text();
      if (!res.ok) {
        let message = "Gagal memuat sertifikat untuk lelang tersebut.";
        try {
          const parsedErr = JSON.parse(text) as { error?: string };
          if (parsedErr.error) message = parsedErr.error;
        } catch {
          // ignore
        }
        setLoadError(message);
        return;
      }
      setJsonInput(text);
    } catch {
      setLoadError("Gagal terhubung ke server untuk memuat sertifikat.");
    } finally {
      setLoadingCert(false);
    }
  };

  const handleVerify = async () => {
    setLoadError(null);
    setOutcome(null);

    if (!jsonInput.trim()) {
      setLoadError("Tempelkan JSON sertifikat atau unggah file .json terlebih dahulu.");
      return;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(jsonInput);
    } catch {
      setOutcome({
        verdict: "DITOLAK",
        reasonCode: "TAMPERED",
        summary:
          "Format JSON rusak atau tidak valid. Sertifikat ditolak secara fail-closed.",
        keyId: "-",
      });
      return;
    }

    const cert = extractCertificateForVerify(parsedJson);
    if (!cert) {
      setOutcome({
        verdict: "DITOLAK",
        reasonCode: "INVALID_INPUT",
        summary:
          "Struktur JSON tidak memiliki field sertifikat Ed25519 yang wajib (keyId, signature, payload).",
        keyId: "-",
      });
      return;
    }

    setVerifying(true);
    try {
      // Cross-check client-side auction/winner fields against signed payload if settlement certificate
      if (
        cert.kind === "AUCTION_SETTLEMENT" &&
        cert.payload &&
        typeof cert.payload === "object"
      ) {
        const p = cert.payload as Record<string, unknown>;
        const tamperedMetadata =
          (cert.auctionId !== undefined && p.auctionId !== cert.auctionId) ||
          (cert.winningBidAmount !== null &&
            cert.winningBidAmount !== undefined &&
            Number(p.winningBidAmount) !== cert.winningBidAmount) ||
          (cert.winningBidHash && p.winningBidHash !== cert.winningBidHash);

        if (tamperedMetadata) {
          setOutcome({
            verdict: "DITOLAK",
            reasonCode: "TAMPERED",
            summary:
              "Terdeteksi manipulasi! Metadata sertifikat (ID lelang / nominal / hash pemenang) tidak cocok dengan payload bertanda tangan.",
            keyId: cert.keyId,
            details: cert,
          });
          return;
        }
      }

      const verifyRes = await fetch("/api/crypto/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domain: cert.domain,
          keyId: cert.keyId,
          signature: cert.signature,
          payload: cert.payload,
          canonicalPayload: cert.canonicalPayload,
        }),
      });

      const verifyData = await verifyRes.json();

      // Optional browser SHA-256 recomputation if revealedNonce is bundled in certificate
      let sha256Match: boolean | null = null;
      let recomputedHash: string | null = null;
      if (
        cert.kind === "AUCTION_SETTLEMENT" &&
        cert.auctionId &&
        cert.winningBidAmount !== null &&
        cert.winningBidAmount !== undefined &&
        cert.revealedNonce &&
        cert.winningBidHash
      ) {
        recomputedHash = await computeClientCommitment(
          cert.auctionId,
          cert.winningBidAmount,
          cert.revealedNonce
        );
        sha256Match =
          recomputedHash.toLowerCase() === cert.winningBidHash.toLowerCase();
      }

      if (verifyData.valid && sha256Match !== false) {
        const keyStatus = verifyData.keyStatus || "ACTIVE";
        setOutcome({
          verdict: "VALID",
          reasonCode: keyStatus,
          summary:
            keyStatus === "ROTATED"
              ? "Tanda tangan digital Ed25519 SAH. Kunci penandatangan berstatus ROTATED (kunci historis terrotasi tetap valid untuk verifikasi arsip)."
              : "Tanda tangan digital Ed25519 SAH dan terverifikasi terhadap kunci publik ACTIVE di registry server.",
          keyId: verifyData.keyId || cert.keyId,
          keyStatus,
          algorithm: verifyData.algorithm || "Ed25519",
          fingerprintSha256: verifyData.fingerprintSha256,
          sha256Match,
          recomputedHash,
          details: cert,
        });
      } else {
        const reasonCode =
          sha256Match === false
            ? "TAMPERED"
            : verifyData.reason || "INVALID_SIGNATURE";

        const reasonSummaryMap: Record<string, string> = {
          KEY_REVOKED:
            "DITOLAK (Fail-Closed): Kunci penandatangan telah DICABUT (REVOKED) oleh kurator administrator.",
          KEY_NOT_FOUND:
            "DITOLAK (Fail-Closed): keyId tidak terdaftar di registry kunci publik Riggisa Parfume Secrète.",
          TAMPERED:
            "DITOLAK (Fail-Closed): Isi sertifikat atau komitmen hash telah dimodifikasi (TAMPERED).",
          INVALID_SIGNATURE:
            "DITOLAK (Fail-Closed): Tanda tangan Ed25519 tidak cocok dengan payload kanonik — indikasi manipulasi data atau pemalsuan sertifikat.",
          INVALID_INPUT:
            "DITOLAK (Fail-Closed): Parameter tanda tangan atau payload tidak valid.",
        };

        setOutcome({
          verdict: "DITOLAK",
          reasonCode,
          summary:
            reasonSummaryMap[reasonCode] ||
            "DITOLAK (Fail-Closed): Verifikasi kriptografi gagal.",
          keyId: verifyData.keyId || cert.keyId,
          keyStatus: verifyData.keyStatus,
          algorithm: verifyData.algorithm,
          fingerprintSha256: verifyData.fingerprintSha256,
          revokedAt: verifyData.revokedAt ?? null,
          revocationReason: verifyData.revocationReason ?? null,
          sha256Match,
          recomputedHash,
          details: cert,
        });
      }
    } catch {
      setOutcome({
        verdict: "DITOLAK",
        reasonCode: "NETWORK_ERROR",
        summary: "Gagal menghubungi endpoint verifikasi /api/crypto/verify.",
        keyId: cert.keyId,
        details: cert,
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans">
      <Navbar />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 flex-1 w-full space-y-8">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-amber-400 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Beranda
          </Link>
        </div>

        {/* Header */}
        <div className="border-b border-zinc-800 pb-6 space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-950/70 border border-indigo-500/30 text-indigo-300 text-xs font-mono font-bold">
            <ShieldCheck className="w-4 h-4" />
            ED25519 DIGITAL SIGNATURE VERIFIER
          </div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-zinc-100">
            Verifikasi Sertifikat Keaslian Pemenang Lelang
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-2xl leading-relaxed">
            Unggah atau tempel file JSON Sertifikat Pemenang (atau Resi Komitmen
            Bid) untuk memverifikasi integritas tanda tangan digital{" "}
            <strong className="text-zinc-200">Ed25519</strong> secara{" "}
            <em>fail-closed</em> terhadap registry kunci publik server.
          </p>
        </div>

        {/* Input Card */}
        <section className="bg-zinc-900/80 border border-zinc-800 rounded-3xl p-6 space-y-5 shadow-xl">
          {/* Quick Loader & File Upload */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-2">
              <label
                htmlFor="cert-file-upload"
                className="text-xs font-bold text-zinc-200 flex items-center gap-1.5"
              >
                <Upload className="w-4 h-4 text-amber-400" />
                Unggah File Sertifikat (.json)
              </label>
              <input
                id="cert-file-upload"
                type="file"
                accept="application/json,.json"
                onChange={handleFileUpload}
                className="block w-full text-xs text-zinc-300 file:mr-3 file:rounded-lg file:border-0 file:bg-amber-500 file:px-3 file:py-1.5 file:font-semibold file:text-zinc-950 hover:file:bg-amber-400 cursor-pointer"
              />
            </div>

            <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-2">
              <label
                htmlFor="auction-id-loader"
                className="text-xs font-bold text-zinc-200 flex items-center gap-1.5"
              >
                <Search className="w-4 h-4 text-indigo-400" />
                Atau Muat Langsung dari ID Lelang Selesai
              </label>
              <div className="flex gap-2">
                <input
                  id="auction-id-loader"
                  type="number"
                  min={1}
                  value={auctionIdInput}
                  onChange={(e) => setAuctionIdInput(e.target.value)}
                  placeholder="Contoh: 4"
                  className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-1.5 text-xs font-mono text-zinc-100 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={handleFetchByAuctionId}
                  disabled={loadingCert}
                  className="px-3.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold border border-zinc-700 cursor-pointer disabled:opacity-50"
                >
                  {loadingCert ? "Memuat..." : "Muat JSON"}
                </button>
              </div>
            </div>
          </div>

          {/* Raw JSON Textarea */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="cert-json-input"
                className="text-xs font-bold text-zinc-200 flex items-center gap-1.5"
              >
                <FileJson className="w-4 h-4 text-amber-400" />
                Payload JSON Sertifikat
              </label>
              {jsonInput && (
                <button
                  type="button"
                  onClick={() => {
                    setJsonInput("");
                    setOutcome(null);
                    setLoadError(null);
                  }}
                  className="text-[11px] text-zinc-400 hover:text-rose-400 cursor-pointer"
                >
                  Bersihkan
                </button>
              )}
            </div>
            <textarea
              id="cert-json-input"
              rows={10}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='Tempel isi file JSON sertifikat (riggisa-certificate-auction-*.json) di sini...'
              className="w-full bg-zinc-950 border border-zinc-800 rounded-2xl p-4 text-xs font-mono text-zinc-200 focus:outline-none focus:border-indigo-500"
            />
          </div>

          {loadError && (
            <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/50 text-rose-300 text-xs flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{loadError}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleVerify}
            disabled={verifying}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs tracking-wide flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-50"
          >
            {verifying ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Memverifikasi Tanda Tangan Ed25519...
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                Verifikasi Keaslian Sertifikat
              </>
            )}
          </button>
        </section>

        {/* Verification Verdict */}
        {outcome && (
          <section
            className={`rounded-3xl border p-6 space-y-4 shadow-xl ${
              outcome.verdict === "VALID"
                ? "bg-emerald-950/50 border-emerald-500/50"
                : "bg-rose-950/50 border-rose-500/50"
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800/60 pb-4">
              <div className="flex items-center gap-3">
                {outcome.verdict === "VALID" ? (
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="w-8 h-8 text-rose-400 shrink-0" />
                )}
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-lg font-serif font-bold ${
                        outcome.verdict === "VALID"
                          ? "text-emerald-300"
                          : "text-rose-300"
                      }`}
                    >
                      STATUS: {outcome.verdict}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold ${
                        outcome.verdict === "VALID"
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                          : "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                      }`}
                    >
                      {outcome.reasonCode}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-200 mt-1 leading-relaxed">
                    {outcome.summary}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono bg-zinc-950/80 p-4 rounded-2xl border border-zinc-800">
              <div>
                <span className="text-zinc-400 block text-[10px]">Key ID</span>
                <span className="text-indigo-300 break-all">{outcome.keyId}</span>
              </div>
              <div>
                <span className="text-zinc-400 block text-[10px]">
                  Status Kunci di Registry
                </span>
                <span className="text-zinc-100 font-bold">
                  {outcome.keyStatus || "-"}
                </span>
              </div>
              {outcome.fingerprintSha256 && (
                <div className="sm:col-span-2">
                  <span className="text-zinc-400 block text-[10px]">
                    SHA-256 Fingerprint Kunci Publik
                  </span>
                  <span className="text-zinc-200 break-all text-[11px]">
                    {outcome.fingerprintSha256}
                  </span>
                </div>
              )}
              {outcome.revocationReason && (
                <div className="sm:col-span-2 text-rose-300 font-sans">
                  <strong>Alasan Pencabutan:</strong> {outcome.revocationReason}
                  {outcome.revokedAt
                    ? ` (${new Date(outcome.revokedAt).toLocaleString("id-ID")})`
                    : ""}
                </div>
              )}
              {outcome.details?.auctionTitle && (
                <div>
                  <span className="text-zinc-400 block text-[10px]">Lelang</span>
                  <span className="text-zinc-100 font-sans font-semibold">
                    {outcome.details.auctionTitle}
                  </span>
                </div>
              )}
              {outcome.details?.winnerUsername && (
                <div>
                  <span className="text-zinc-400 block text-[10px]">
                    Pemenang &amp; Nominal
                  </span>
                  <span className="text-emerald-300 font-bold">
                    {outcome.details.winnerUsername} — Rp{" "}
                    {(outcome.details.winningBidAmount || 0).toLocaleString(
                      "id-ID"
                    )}
                  </span>
                </div>
              )}
              {outcome.sha256Match !== null &&
                outcome.sha256Match !== undefined && (
                  <div className="sm:col-span-2 pt-2 border-t border-zinc-800">
                    <span className="text-zinc-400 block text-[10px]">
                      Audit Ulang Komitmen SHA-256 di Browser
                    </span>
                    <span
                      className={
                        outcome.sha256Match
                          ? "text-emerald-300 font-bold"
                          : "text-rose-300 font-bold"
                      }
                    >
                      {outcome.sha256Match
                        ? "COCOK (SHA-256 Verified)"
                        : "TIDAK COCOK (Commitment Tampered)"}
                    </span>
                  </div>
                )}
            </div>
          </section>
        )}

        {/* Public Key Registry Transparency Table */}
        <section className="bg-zinc-900/80 border border-zinc-800 rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
            <h2 className="text-base font-serif font-bold text-zinc-100 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-400" />
              Registry Kunci Publik Ed25519 (Transparansi Publik)
            </h2>
            <button
              type="button"
              onClick={() => void loadPublicKeys()}
              className="text-xs text-zinc-400 hover:text-amber-400 flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang
            </button>
          </div>

          {loadingKeys ? (
            <p className="text-xs text-zinc-400 font-mono">
              Memuat registry kunci publik...
            </p>
          ) : publicKeys.length === 0 ? (
            <p className="text-xs text-zinc-400">
              Belum ada kunci publik Ed25519 yang diterbitkan di server.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 text-[11px]">
                    <th className="py-2.5 px-3">Key ID</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Algoritma</th>
                    <th className="py-2.5 px-3">Fingerprint SHA-256</th>
                    <th className="py-2.5 px-3">Dibuat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {publicKeys.map((k) => (
                    <tr key={k.keyId}>
                      <td className="py-2.5 px-3 text-indigo-300 font-bold">
                        {k.keyId}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            k.status === "ACTIVE"
                              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                              : k.status === "ROTATED"
                              ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                              : "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                          }`}
                        >
                          {k.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-zinc-300">{k.algorithm}</td>
                      <td
                        className="py-2.5 px-3 text-zinc-400 text-[11px]"
                        title={k.fingerprintSha256}
                      >
                        {k.fingerprintSha256.slice(0, 16)}...
                        {k.fingerprintSha256.slice(-12)}
                      </td>
                      <td className="py-2.5 px-3 text-zinc-400 text-[11px] whitespace-nowrap">
                        {new Date(k.createdAt).toLocaleString("id-ID")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
