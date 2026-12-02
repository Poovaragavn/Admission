import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getAuthenticatedContext } from "@/lib/auth";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Students Import Template");

  sheet.columns = [
    { header: "full_name", key: "full_name", width: 24 },
    { header: "mobile", key: "mobile", width: 16 },
    { header: "whatsapp_number", key: "whatsapp_number", width: 16 },
    { header: "email", key: "email", width: 26 },
    { header: "date_of_birth", key: "date_of_birth", width: 14 },
    { header: "gender", key: "gender", width: 12 },
    { header: "parent_name", key: "parent_name", width: 22 },
    { header: "parent_contact", key: "parent_contact", width: 16 },
    { header: "address", key: "address", width: 30 },
    { header: "district", key: "district", width: 18 },
    { header: "state", key: "state", width: 16 },
    { header: "pin_code", key: "pin_code", width: 10 },
    { header: "tenth_marks", key: "tenth_marks", width: 12 },
    { header: "twelfth_marks", key: "twelfth_marks", width: 12 },
    { header: "education_board", key: "education_board", width: 16 },
    { header: "passing_year", key: "passing_year", width: 12 },
    { header: "referral_source", key: "referral_source", width: 20 },
  ];

  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0B1B36" },
  };

  sheet.addRow({
    full_name: "Sample Student Name",
    mobile: "+919876543210",
    whatsapp_number: "+919876543210",
    email: "student@example.com",
    date_of_birth: "2007-05-15",
    gender: "male",
    parent_name: "Sample Parent",
    parent_contact: "+919876543211",
    address: "123 Main Street",
    district: "Bengaluru Urban",
    state: "Karnataka",
    pin_code: "560001",
    tenth_marks: "90%",
    twelfth_marks: "88%",
    education_board: "CBSE",
    passing_year: 2026,
    referral_source: "Excel Import",
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="admitflow-student-import-template.xlsx"',
    },
  });
}
