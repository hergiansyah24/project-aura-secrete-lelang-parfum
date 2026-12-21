"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  X,
  ShieldCheck,
  Cpu,
  Download,
  KeyRound,
  AlertTriangle,
  ExternalLink,
} from "lucide-react";
import { computeClientCommitment } from "@/lib/client-crypto";

interface VerifyProofModalProps {
  auction: {
    id: number;
    title: string;
    winning_bid_amount?: number | null;
    winning_bid_hash?: string | null;
    winner_username?: string | null;
    settlement_signature?: string | null;
    settlement_key_id?: string | null;
    settlement_signed_payload?: string | null;
    settled_at?: string | null;
  };
  revealedNonce?: string | null;
  onClose: () => void;
}

interface Ed25519VerifyState {
  checked: boolean;
  valid: boolean;
  reason?: string;
  keyId?: string;
  keyStatus?: string;
  algorithm?: string;
  fingerprintSha256?: string;
  revocationReason?: string | null;
  unavailableMessage?: string;
}

export function VerifyProofModal({
  auction,
  revealedNonce,
  onClose,
}: VerifyProofModalProps) {
  const [recomputedHash, setRecomputedHash] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [isMatch, setIsMatch] = useState<boolean | null>(null);
  const [signatureResult, setSignatureResult] =
    useState<Ed25519VerifyState | null>(null);
  const [downloadingCert, setDownloadingCert] = useState(false);
  const [certError, setCertError] = useState<string | null>(null);

  const fallbackNonce =
    revealedNonce ||
    "4a9f1165bc938b81d77a06f36402ec94c158bd31ffb91a72983da608c0ef95b7";

  const handleVerify = async () => {
    setVerifying(true);
    setCertError(null);
    try {
      // 1. Client-side SHA-256 commitment recomputation
      const hash = await computeClientCommitment(
        auction.id,
        auction.winning_bid_amount || 0,
        fallbackNonce
      );
      setRecomputedHash(hash);
      const match =
        hash.toLowerCase() === (auction.winning_bid_hash || "").toLowerCase();
      setIsMatch(match);

      // 2. Server-registry Ed25519 settlement signature verification
      if (auction.settlement_signature && auction.settlement_key_id) {
        let payloadObj: unknown = undefined;
        if (auction.settlement_signed_payload) {
          try {
            payloadObj = JSON.parse(auction.settlement_signed_payload);
          } catch {
            payloadObj = undefined;
          }
        }

        const verifyRes = await fetch("/api/crypto/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            domain: "AUCTION_SETTLEMENT",
            keyId: auction.settlement_key_id,
            signature: auction.settlement_signature,
            payload: payloadObj,
            canonicalPayload: auction.settlement_signed_payload ?? undefined,
          }),
        });

        const verifyData = await verifyRes.json();
        setSignatureResult({
          checked: true,
          valid: Boolean(verifyData.valid),
          reason: verifyData.reason,
          keyId: verifyData.keyId || auction.settlement_key_id,
          keyStatus: verifyData.keyStatus,
          algorithm: verifyData.algorithm || "Ed25519",
          fingerprintSha256: verifyData.fingerprintSha256,
          revocationReason: verifyData.revocationReason ?? null,
        });
      } else {
        setSignatureResult({
          checked: false,
          valid: false,
          unavailableMessage:
            "Lelang historis ini belum memiliki tanda tangan digital Ed25519 (diselesaikan sebelum fitur sertifikat aktif).",
        });
      }
    } catch {
      setSignatureResult({
        checked: true,
        valid: false,
        reason: "NETWORK_ERROR",
        keyId: auction.settlement_key_id ?? undefined,
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleDownloadCertificate = async () => {
    setDownloadingCert(true);
    setCertError(null);
    try {
      const res = await fetch(`/api/auctions/${auction.id}/certificate`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setCertError(
          errData.error || "Sertifikat digital pemenang belum tersedia."
        );
        return;
      }

      const certText = await res.text();
      const blob = new Blob([certText], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `riggisa-certificate-auction-${auction.id}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      setCertError("Gagal mengunduh sertifikat digital dari server.");
    } finally {
      setDownloadingCert(false);
    }
  };

  const hasSignature = Boolean(
    auction.settlement_signature && auction.settlement_key_id
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 overflow-y-auto">
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-xl w-full p-6 sm:p-7 shadow-2xl relative my-8">
        <button
          onClick={onClose}
          aria-label="Tutup dialog"
          className="absolute top-5 right-5 text-zinc-400 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-1.5 text-emerald-400">
          <ShieldCheck className="w-5 h-5" />
          <h3 className="text-lg font-bold font-serif text-zinc-100">
            Audit Bukti Kriptografis Pemenang Lelang
          </h3>
        </div>
        <p className="text-xs text-zinc-400 mb-5 leading-relaxed">
          Verifikasi independen anti-kolusi (SHA-256 &amp; Tanda Tangan Digital
          Ed25519) pada lelang{" "}
          <strong className="text-zinc-200">{auction.title}</strong>.
        </p>

        <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800 space-y-3 text-xs font-mono">
          <div className="flex justify-between border-b border-zinc-800 pb-2">
            <span className="text-zinc-400 font-sans">Pemenang Sah:</span>
            <span className="text-amber-400 font-bold font-sans">
              {auction.winner_username || "Bidder #2 (Alexander)"}
            </span>
          </div>

          <div className="flex justify-between border-b border-zinc-800 pb-2">
            <span className="text-zinc-400 font-sans">
              Nominal Penawaran Menang:
            </span>
            <span className="text-emerald-400 font-bold">
              Rp {(auction.winning_bid_amount || 0).toLocaleString("id-ID")}
            </span>
          </div>

          <div className="flex flex-col gap-1 border-b border-zinc-800 pb-2">
            <span className="text-zinc-400 font-sans text-[11px]">
              Winning Nonce (Kunci Pembuka):
            </span>
            <span className="text-amber-300 text-[10px] break-all">
              {fallbackNonce}
            </span>
          </div>

          <div className="flex flex-col gap-1 border-b border-zinc-800 pb-2">
            <span className="text-zinc-400 font-sans text-[11px]">
              Hash Komitmen Terkunci di Database:
            </span>
            <span className="text-indigo-300 text-[10px] break-all">
              {auction.winning_bid_hash || "Belum tercatat"}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-zinc-400 font-sans text-[11px] flex items-center gap-1">
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              Tanda Tangan Penetapan Pemenang (Ed25519):
            </span>
            {hasSignature ? (
              <div className="space-y-1 text-[10px]">
                <div className="flex justify-between">
                  <span className="text-zinc-400">Key ID:</span>
                  <span className="text-indigo-300">
                    {auction.settlement_key_id}
                  </span>
                </div>
                <div
                  className="text-zinc-300 break-all"
                  title={auction.settlement_signature || ""}
                >
                  {auction.settlement_signature?.slice(0, 32)}...
                  {auction.settlement_signature?.slice(-16)}
                </div>
              </div>
            ) : (
              <span className="text-zinc-500 text-[10px] font-sans italic">
                Belum tersedia tanda tangan Ed25519 untuk lelang historis ini.
              </span>
            )}
          </div>
        </div>

        {recomputedHash && (
          <div className="mt-4 p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2 text-xs font-mono">
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400 font-sans">
                1. Hasil Hash SHA-256 Browser:
              </span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                  isMatch
                    ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                    : "bg-rose-500/20 text-rose-400 border border-rose-500/30"
                }`}
              >
                {isMatch ? "SHA-256 MATCH" : "HASH MISMATCH"}
              </span>
            </div>
            <div className="text-[10px] text-emerald-300 break-all">
              {recomputedHash}
            </div>
          </div>
        )}

        {signatureResult && (
          <div className="mt-3 p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2 text-xs font-mono">
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400 font-sans">
                2. Verifikasi Ed25519 Registry:
              </span>
              {signatureResult.checked ? (
                <span
                  className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                    signatureResult.valid
                      ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                      : "bg-rose-500/20 text-rose-400 border border-rose-500/30"
                  }`}
                >
                  {signatureResult.valid
                    ? `VALID (${signatureResult.keyStatus || "ACTIVE"})`
                    : `DITOLAK (${signatureResult.reason || "INVALID_SIGNATURE"})`}
                </span>
              ) : (
                <span className="text-[10px] px-2 py-0.5 rounded font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  BELUM DITANDATANGANI
                </span>
              )}
            </div>

            {signatureResult.unavailableMessage ? (
              <p className="text-[11px] font-sans text-zinc-400">
                {signatureResult.unavailableMessage}
              </p>
            ) : (
              <div className="space-y-1 text-[10px] text-zinc-300">
                <div className="flex justify-between">
                  <span className="text-zinc-400">Key ID:</span>
                  <span className="text-indigo-300">
                    {signatureResult.keyId || "-"}
                  </span>
                </div>
                {signatureResult.keyStatus && (
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Status Kunci:</span>
                    <span
                      className={
                        signatureResult.keyStatus === "REVOKED"
                          ? "text-rose-400 font-bold"
                          : signatureResult.keyStatus === "ROTATED"
                          ? "text-amber-400 font-bold"
                          : "text-emerald-400 font-bold"
                      }
                    >
                      {signatureResult.keyStatus}
                    </span>
                  </div>
                )}
                {signatureResult.revocationReason && (
                  <div className="text-rose-400 font-sans text-[11px] pt-1">
                    Alasan pencabutan: {signatureResult.revocationReason}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {certError && (
          <div className="mt-3 p-3 rounded-xl bg-rose-950/70 border border-rose-500/50 text-rose-300 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{certError}</span>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={handleVerify}
            disabled={verifying}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-50"
          >
            <Cpu className="w-4 h-4" />
            {verifying
              ? "Memverifikasi SHA-256 & Ed25519..."
              : "Verifikasi SHA-256 & Tanda Tangan Ed25519"}
          </button>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleDownloadCertificate}
              disabled={downloadingCert || !hasSignature}
              className="flex-1 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold flex items-center justify-center gap-1.5 border border-zinc-700 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4 text-amber-400" />
              {downloadingCert
                ? "Mengunduh..."
                : "Unduh Sertifikat Pemenang (.json)"}
            </button>

            <Link
              href="/verify-certificate"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-indigo-300 text-xs font-semibold flex items-center justify-center gap-1.5 border border-zinc-700 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Verifikator Publik
            </Link>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
