(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
    return;
  }

  root.PrintLogic = factory();
}(typeof globalThis !== "undefined" ? globalThis : this, () => {
  const PAPER_SIZES = {
    A5: [419.53, 595.28],
    A4: [595.28, 841.89],
    A3: [841.89, 1190.55],
    Letter: [612, 792],
    Legal: [612, 1008]
  };

  function parsePageRange(raw, totalPages) {
    const value = String(raw || "").trim();
    if (!value) {
      return Array.from({ length: totalPages }, (_, index) => index);
    }

    const indexes = new Set();
    const parts = value.split(",");

    for (const part of parts) {
      const token = part.trim();
      if (!token) {
        continue;
      }

      const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
      if (rangeMatch) {
        const start = Number(rangeMatch[1]);
        const end = Number(rangeMatch[2]);
        if (start < 1 || end < 1 || start > end || start > totalPages || end > totalPages) {
          throw new Error(`Khoảng trang không hợp lệ: "${token}".`);
        }
        for (let pageNo = start; pageNo <= end; pageNo += 1) {
          indexes.add(pageNo - 1);
        }
        continue;
      }

      if (!/^\d+$/.test(token)) {
        throw new Error(`Không đọc được mục trang: "${token}".`);
      }

      const pageNo = Number(token);
      if (pageNo < 1 || pageNo > totalPages) {
        throw new Error(`Trang ${pageNo} nằm ngoài file PDF.`);
      }
      indexes.add(pageNo - 1);
    }

    const sorted = Array.from(indexes).sort((a, b) => a - b);
    if (!sorted.length) {
      throw new Error("Bạn chưa nhập trang cần in.");
    }
    return sorted;
  }

  function getSheetDimensions(paperSize, orientation) {
    const base = PAPER_SIZES[paperSize] || PAPER_SIZES.A4;
    return orientation === "landscape"
      ? { width: base[1], height: base[0] }
      : { width: base[0], height: base[1] };
  }

  function getLayoutGrid(pagesPerSheet, orientation) {
    if (pagesPerSheet === 2) {
      return orientation === "landscape"
        ? { columns: 2, rows: 1 }
        : { columns: 1, rows: 2 };
    }

    if (pagesPerSheet === 4) {
      return { columns: 2, rows: 2 };
    }

    if (pagesPerSheet === 8) {
      return orientation === "landscape"
        ? { columns: 4, rows: 2 }
        : { columns: 2, rows: 4 };
    }

    if (pagesPerSheet === 16) {
      return { columns: 4, rows: 4 };
    }

    return { columns: 1, rows: 1 };
  }

  function buildDuplexPassPlan(totalPages, firstPassChoice) {
    const pages = Array.from({ length: totalPages }, (_, i) => i);
    if (pages.length % 2 !== 0) {
      pages.push(-1);
    }
    
    const oddPages = pages.filter((_, i) => i % 2 === 0);
    const evenPages = pages.filter((_, i) => i % 2 === 1);
    
    const oddFirst = firstPassChoice === "odd";
    const firstIndexes = oddFirst ? [...oddPages] : [...evenPages];
    const secondIndexes = oddFirst ? [...evenPages] : [...oddPages];

    return {
      oddFirst,
      firstIndexes,
      secondIndexes,
      needsTrailingBlank: false
    };
  }

  function shouldRotateSecondPassForLayout(pagesPerSheet, duplexEdge) {
    // For manual duplex, the user physically flips the paper according to the duplexEdge.
    // This physical flip naturally aligns the back side correctly.
    // Therefore, no software rotation is needed.
    return false;
  }

  return {
    PAPER_SIZES,
    parsePageRange,
    getSheetDimensions,
    getLayoutGrid,
    buildDuplexPassPlan,
    shouldRotateSecondPassForLayout
  };
}));
