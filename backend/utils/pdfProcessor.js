const pdfParse = require('pdf-parse');
const fs = require('fs');

/**
 * Parse a PDF file and extract text with page information
 */
async function parsePDF(filePath) {
  const dataBuffer = fs.readFileSync(filePath);
  
  const pages = [];
  let currentPage = 0;
  
  const options = {
    pagerender: function(pageData) {
      return pageData.getTextContent().then(function(textContent) {
        let pageText = '';
        for (const item of textContent.items) {
          pageText += item.str + ' ';
        }
        pages.push({
          pageNumber: ++currentPage,
          text: pageText.trim()
        });
        return pageText;
      });
    }
  };

  const data = await pdfParse(dataBuffer, options);
  
  return {
    totalPages: data.numpages,
    fullText: data.text,
    pages: pages.length > 0 ? pages : buildPagesFromText(data.text, data.numpages),
    info: data.info
  };
}

/**
 * Fallback: build page objects from full text when page render isn't available
 */
function buildPagesFromText(fullText, totalPages) {
  const pages = [];
  const textLength = fullText.length;
  const charsPerPage = Math.ceil(textLength / (totalPages || 1));
  
  for (let i = 0; i < totalPages; i++) {
    const start = i * charsPerPage;
    const end = Math.min((i + 1) * charsPerPage, textLength);
    pages.push({
      pageNumber: i + 1,
      text: fullText.slice(start, end)
    });
  }
  
  return pages;
}

/**
 * Split text into overlapping chunks for better RAG performance
 * @param {string} text - Text to split
 * @param {number} chunkSize - Size of each chunk in characters
 * @param {number} overlap - Overlap between chunks
 * @param {number} pageNumber - Page this text comes from
 */
function splitIntoChunks(text, chunkSize = 1000, overlap = 200, pageNumber = 1) {
  const chunks = [];
  let start = 0;
  
  while (start < text.length) {
    let end = start + chunkSize;
    
    // Try to break at sentence boundary
    if (end < text.length) {
      const sentenceEnd = text.lastIndexOf('.', end);
      const newlineEnd = text.lastIndexOf('\n', end);
      const breakPoint = Math.max(sentenceEnd, newlineEnd);
      
      if (breakPoint > start + chunkSize / 2) {
        end = breakPoint + 1;
      }
    }
    
    const chunk = text.slice(start, end).trim();
    if (chunk.length > 50) { // Skip very small chunks
      chunks.push({
        text: chunk,
        pageNumber,
        startChar: start,
        endChar: end
      });
    }
    
    start = end - overlap;
    if (start >= text.length) break;
  }
  
  return chunks;
}

/**
 * Process PDF pages into document chunks
 */
function createDocumentChunks(pages, documentId, filename, chunkSize = 1000, overlap = 200) {
  const chunks = [];
  
  for (const page of pages) {
    if (!page.text || page.text.trim().length < 50) continue;
    
    const pageChunks = splitIntoChunks(page.text, chunkSize, overlap, page.pageNumber);
    
    for (const chunk of pageChunks) {
      chunks.push({
        documentId,
        filename,
        pageNumber: chunk.pageNumber,
        text: chunk.text,
        startChar: chunk.startChar,
        endChar: chunk.endChar,
        createdAt: new Date()
      });
    }
  }
  
  return chunks;
}

module.exports = { parsePDF, splitIntoChunks, createDocumentChunks };
