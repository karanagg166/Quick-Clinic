"use client";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import {
  FileText,
  Calendar,
  Building2,
  Eye,
  Download,
  Loader2,
  FileSpreadsheet,
} from "lucide-react";
import { humanizeEnum } from "@/lib/utils";

export interface DoctorMedicalDocument {
  id: string;
  patientId: string;
  title: string;
  type: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  reportDate: string;
  hospitalOrDoctor?: string | null;
  notes?: string | null;
  processingStatus: "PENDING" | "QUEUED" | "PROCESSING" | "READY" | "FAILED";
  processingError?: string | null;
  processedAt?: string | null;
  createdAt: string;
}

interface DoctorMedicalDocumentCardProps {
  document: DoctorMedicalDocument;
  patientId: string;
  onView: (doc: DoctorMedicalDocument) => void;
  onDownload: (doc: DoctorMedicalDocument) => void;
  isLoading: boolean;
}

export function DoctorMedicalDocumentCard({
  document,
  onView,
  onDownload,
  isLoading,
}: DoctorMedicalDocumentCardProps) {
  const formatBytes = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
  };

  const getTypeBadgeVariant = (type: string) => {
    switch (type) {
      case "LAB_REPORT":
        return "bg-accent text-primary border-primary/30";
      case "PRESCRIPTION":
        return "bg-success-soft text-success border-success-line";
      case "RADIOLOGY_SCAN":
        return "bg-info-soft text-info border-info-line";
      case "DISCHARGE_SUMMARY":
        return "bg-warning-soft text-warning border-warning-line";
      default:
        return "bg-muted text-muted-foreground border-border";
    }
  };

  const isPdf = document.mimeType.includes("pdf");

  return (
    <Card className="transition-all duration-200 border bg-card flex flex-col justify-between overflow-hidden">
      <CardHeader className="p-4 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isPdf
                ? "bg-danger-soft text-danger"
                : "bg-accent text-primary"
            }`}>
              {isPdf ? <FileText className="w-5 h-5" /> : <FileSpreadsheet className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h4 className="font-semibold text-sm text-foreground truncate" title={document.title}>
                {document.title}
              </h4>
              <p className="text-[11px] text-muted-foreground truncate">
                {document.fileName} • {formatBytes(document.fileSize)}
              </p>
            </div>
          </div>
          <div className="shrink-0 flex flex-col items-end gap-1">
            <Badge variant="outline" className={`text-[11px] font-medium border ${getTypeBadgeVariant(document.type)}`}>
              {humanizeEnum(document.type)}
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 pt-1 space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-2 text-muted-foreground pt-2 border-t">
          <div className="flex items-center gap-1.5 truncate">
            <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
            <span className="truncate">
              {document.reportDate ? format(new Date(document.reportDate), "MMM d, yyyy") : "No date"}
            </span>
          </div>

          <div className="flex items-center gap-1.5 truncate">
            <Building2 className="w-3.5 h-3.5 text-primary shrink-0" />
            <span className="truncate" title={document.hospitalOrDoctor || "Unspecified"}>
              {document.hospitalOrDoctor || "Unspecified"}
            </span>
          </div>
        </div>

        {document.notes && (
          <p className="text-[11px] text-muted-foreground bg-muted/30 p-2 rounded-lg line-clamp-2 border">
            {document.notes}
          </p>
        )}

        {/* Read-only Action Buttons */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t">
          <Button
            size="sm"
            variant="outline"
            disabled={isLoading}
            onClick={() => onView(document)}
            className="text-xs font-semibold gap-1.5 h-8 rounded-lg"
          >
            {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5 text-primary" />}
            View
          </Button>

          <Button
            size="sm"
            variant="secondary"
            disabled={isLoading}
            onClick={() => onDownload(document)}
            className="text-xs font-semibold gap-1.5 h-8 rounded-lg"
          >
            {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Download
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
