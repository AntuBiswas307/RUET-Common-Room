import { describe, it, expect, vi, beforeEach } from 'vitest';
import { analyzeTextSentiment, processPostSentiment, resetGenAIClient, hasMeaningfulText } from '../src/services/sentiment';
import { Post } from '../src/models/Post';
import { SENTIMENT_STATUS } from '@ruet/shared';

// Mock the GoogleGenerativeAI module
vi.mock('@google/generative-ai', () => {
  return {
    GoogleGenerativeAI: vi.fn().mockImplementation(() => {
      return {
        getGenerativeModel: vi.fn().mockReturnValue({
          generateContent: vi.fn(),
        }),
      };
    }),
  };
});

describe('Sentiment Analysis Service & Background Worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetGenAIClient();
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    process.env.GEMINI_MODEL = 'gemini-3.6-flash';
  });

  describe('hasMeaningfulText utility', () => {
    it('should return false for empty, whitespace, or punctuation-only strings', () => {
      expect(hasMeaningfulText('')).toBe(false);
      expect(hasMeaningfulText('   ')).toBe(false);
      expect(hasMeaningfulText('... ??? !!!')).toBe(false);
      expect(hasMeaningfulText('😊👍')).toBe(false);
      expect(hasMeaningfulText('hi')).toBe(false);
    });

    it('should return true for natural language sentences with >= 5 alphanumeric characters', () => {
      expect(hasMeaningfulText('Hello RUET')).toBe(true);
      expect(hasMeaningfulText('Great project demonstration photo!')).toBe(true);
      expect(hasMeaningfulText('Image upload test.')).toBe(true);
    });
  });

  describe('analyzeTextSentiment', () => {
    it('should parse valid structured JSON output and validate against Zod schema', async () => {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const mockGenerateContent = vi.fn().mockResolvedValue({
        response: {
          text: () => JSON.stringify({
            sentiment: 'positive',
            confidence: 0.94,
            explanation: 'The student post shares genuine praise for academic resources.',
            emotions: ['enthusiasm', 'gratitude'],
          }),
        },
      });

      (GoogleGenerativeAI as any).mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: mockGenerateContent,
        }),
      }));

      const result = await analyzeTextSentiment('The university library has extended its study hours!');
      expect(result.sentiment).toBe('positive');
      expect(result.confidence).toBe(0.94);
      expect(result.explanation).toContain('praise');
      expect(result.emotions).toContain('gratitude');
    });

    it('should strip markdown code blocks and parse JSON cleanly', async () => {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const mockGenerateContent = vi.fn().mockResolvedValue({
        response: {
          text: () => '```json\n{\n  "sentiment": "negative",\n  "confidence": 0.88,\n  "explanation": "Frustration regarding lab equipment."\n}\n```',
        },
      });

      (GoogleGenerativeAI as any).mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: mockGenerateContent,
        }),
      }));

      const result = await analyzeTextSentiment('Lab instruments in room 204 are malfunctioning.');
      expect(result.sentiment).toBe('negative');
      expect(result.confidence).toBe(0.88);
      expect(result.emotions).toEqual([]);
    });

    it('should automatically retry on transient 503 errors and succeed when model recovers', async () => {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const mockGenerateContent = vi
        .fn()
        .mockRejectedValueOnce(new Error('[503 Service Unavailable] high demand'))
        .mockResolvedValueOnce({
          response: {
            text: () => JSON.stringify({
              sentiment: 'neutral',
              confidence: 0.95,
              explanation: 'System message after retry.',
              emotions: [],
            }),
          },
        });

      (GoogleGenerativeAI as any).mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: mockGenerateContent,
        }),
      }));

      const result = await analyzeTextSentiment('Image upload test.');
      expect(mockGenerateContent).toHaveBeenCalledTimes(2);
      expect(result.sentiment).toBe('neutral');
    });
  });

  describe('processPostSentiment worker', () => {
    it('1. should successfully analyze and cache sentiment for a text-only post', async () => {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const mockGenerateContent = vi.fn().mockResolvedValue({
        response: {
          text: () => JSON.stringify({
            sentiment: 'positive',
            confidence: 0.96,
            explanation: 'Student expressing satisfaction with library hours.',
            emotions: ['satisfaction'],
          }),
        },
      });

      (GoogleGenerativeAI as any).mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: mockGenerateContent,
        }),
      }));

      vi.spyOn(Post, 'findById').mockReturnValue({
        select: vi.fn().mockResolvedValue({
          _id: 'post-text-only-1',
          images: [],
          sentimentReport: { status: SENTIMENT_STATUS.PENDING },
        }),
      } as any);

      const updateSpy = vi.spyOn(Post, 'findByIdAndUpdate').mockResolvedValue({} as any);

      await processPostSentiment('post-text-only-1', 'The extended library hours are fantastic!');

      expect(updateSpy).toHaveBeenCalledWith(
        'post-text-only-1',
        expect.objectContaining({
          $set: expect.objectContaining({
            sentimentReport: expect.objectContaining({
              status: SENTIMENT_STATUS.COMPLETED,
              sentiment: 'positive',
              confidence: 0.96,
            }),
          }),
        })
      );
    });

    it('2. should analyze text regardless of attached images for a post containing both text and images', async () => {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const mockGenerateContent = vi.fn().mockResolvedValue({
        response: {
          text: () => JSON.stringify({
            sentiment: 'neutral',
            confidence: 0.98,
            explanation: 'The user is testing system upload capability.',
            emotions: [],
          }),
        },
      });

      (GoogleGenerativeAI as any).mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: mockGenerateContent,
        }),
      }));

      vi.spyOn(Post, 'findById').mockReturnValue({
        select: vi.fn().mockResolvedValue({
          _id: 'post-with-image-2',
          images: [{ url: 'http://localhost:4000/api/media/file?pathname=ruet-common-room/posts/test.jpg' }],
          sentimentReport: { status: SENTIMENT_STATUS.PENDING },
        }),
      } as any);

      const updateSpy = vi.spyOn(Post, 'findByIdAndUpdate').mockResolvedValue({} as any);

      await processPostSentiment('post-with-image-2', 'Image upload test.');

      expect(updateSpy).toHaveBeenCalledWith(
        'post-with-image-2',
        expect.objectContaining({
          $set: expect.objectContaining({
            sentimentReport: expect.objectContaining({
              status: SENTIMENT_STATUS.COMPLETED,
              sentiment: 'neutral',
              confidence: 0.98,
            }),
          }),
        })
      );
    });

    it('3. should mark an image-only post (no meaningful text) as not_applicable without calling Gemini', async () => {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const mockGenerateContent = vi.fn();

      (GoogleGenerativeAI as any).mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: mockGenerateContent,
        }),
      }));

      vi.spyOn(Post, 'findById').mockReturnValue({
        select: vi.fn().mockResolvedValue({
          _id: 'post-image-only-3',
          images: [{ url: 'http://localhost:4000/api/media/file?pathname=ruet-common-room/posts/photo.jpg' }],
          sentimentReport: { status: SENTIMENT_STATUS.PENDING },
        }),
      } as any);

      const updateSpy = vi.spyOn(Post, 'findByIdAndUpdate').mockResolvedValue({} as any);

      // Post has no text or only whitespace/emoji
      await processPostSentiment('post-image-only-3', '   ');

      expect(mockGenerateContent).not.toHaveBeenCalled();
      expect(updateSpy).toHaveBeenCalledWith(
        'post-image-only-3',
        expect.objectContaining({
          $set: expect.objectContaining({
            sentimentReport: expect.objectContaining({
              status: SENTIMENT_STATUS.NOT_APPLICABLE,
              explanation: expect.stringContaining('image attachment only'),
            }),
          }),
        })
      );
    });

    it('4. should accurately report failed status when Gemini API fails and retries are exhausted', async () => {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const mockGenerateContent = vi.fn().mockRejectedValue(new Error('Invalid API key provided.'));

      (GoogleGenerativeAI as any).mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: mockGenerateContent,
        }),
      }));

      vi.spyOn(Post, 'findById').mockReturnValue({
        select: vi.fn().mockResolvedValue({
          _id: 'post-fail-4',
          sentimentReport: { status: SENTIMENT_STATUS.PENDING },
        }),
      } as any);

      const updateSpy = vi.spyOn(Post, 'findByIdAndUpdate').mockResolvedValue({} as any);

      await processPostSentiment('post-fail-4', 'Testing Gemini failure handling');

      expect(updateSpy).toHaveBeenCalledWith(
        'post-fail-4',
        expect.objectContaining({
          $set: expect.objectContaining({
            sentimentReport: expect.objectContaining({
              status: SENTIMENT_STATUS.FAILED,
              error: 'Invalid API key provided.',
            }),
          }),
        })
      );
    });

    it('5. should not re-run if post already has completed or not_applicable sentiment', async () => {
      const mockFindById = vi.spyOn(Post, 'findById').mockReturnValue({
        select: vi.fn().mockResolvedValue({
          sentimentReport: { status: SENTIMENT_STATUS.COMPLETED, sentiment: 'positive' },
        }),
      } as any);

      const mockFindByIdAndUpdate = vi.spyOn(Post, 'findByIdAndUpdate');

      await processPostSentiment('post-cached-5', 'Sample text');

      expect(mockFindById).toHaveBeenCalledWith('post-cached-5');
      expect(mockFindByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('6. should prevent duplicate concurrent execution for the same post and jobId', async () => {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      let resolveInference: any;
      const inferencePromise = new Promise<any>((resolve) => {
        resolveInference = resolve;
      });

      const mockGenerateContent = vi.fn().mockReturnValue(inferencePromise);

      (GoogleGenerativeAI as any).mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: mockGenerateContent,
        }),
      }));

      vi.spyOn(Post, 'findById').mockReturnValue({
        select: vi.fn().mockResolvedValue({
          _id: 'post-concurrent-6',
          sentimentReport: { status: SENTIMENT_STATUS.PENDING, jobId: 'job-123' },
        }),
      } as any);

      vi.spyOn(Post, 'findByIdAndUpdate').mockResolvedValue({} as any);

      // Launch two concurrent calls with the exact same jobId
      const p1 = processPostSentiment('post-concurrent-6', 'Meaningful sentence for testing concurrency', 'job-123');
      const p2 = processPostSentiment('post-concurrent-6', 'Meaningful sentence for testing concurrency', 'job-123');

      // They must be the exact same promise instance (no duplicate concurrent job started)
      expect(p1).toBe(p2);

      // Resolve the model output
      resolveInference({
        response: {
          text: () => JSON.stringify({ sentiment: 'positive', confidence: 0.9, explanation: 'Test explanation' }),
        },
      });

      await Promise.all([p1, p2]);
      expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    });

    it('7. should ensure an older analysis job cannot overwrite a newer edit version', async () => {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const mockGenerateContent = vi.fn().mockResolvedValue({
        response: {
          text: () => JSON.stringify({ sentiment: 'negative', confidence: 0.9, explanation: 'Old analysis result' }),
        },
      });

      (GoogleGenerativeAI as any).mockImplementation(() => ({
        getGenerativeModel: () => ({
          generateContent: mockGenerateContent,
        }),
      }));

      // Initial lookup succeeds with job-old
      const mockSelect = vi.fn()
        .mockResolvedValueOnce({
          _id: 'post-version-7',
          sentimentReport: { status: SENTIMENT_STATUS.PENDING, jobId: 'job-old' },
        })
        // Second lookup after Gemini finishes returns job-new (post was edited during analysis)
        .mockResolvedValueOnce({
          _id: 'post-version-7',
          sentimentReport: { status: SENTIMENT_STATUS.PENDING, jobId: 'job-new' },
        });

      vi.spyOn(Post, 'findById').mockReturnValue({
        select: mockSelect,
      } as any);

      const updateSpy = vi.spyOn(Post, 'findByIdAndUpdate');

      await processPostSentiment('post-version-7', 'Some text being analyzed by older job', 'job-old');

      // Because the post in DB now has job-new, the older job must NOT overwrite it with findByIdAndUpdate
      expect(updateSpy).not.toHaveBeenCalled();
    });
  });
});

