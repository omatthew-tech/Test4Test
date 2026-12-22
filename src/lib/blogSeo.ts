import { getPublishedBlogPosts, type BlogPost } from "../data/blogPosts";
import { getAbsoluteUrl, type PageMetadata } from "./pageMetadata";

export function getPostSeoImage(post: BlogPost) {
  return post.ogImage ?? post.coverImage ?? post.previewImage ?? null;
}

export function getBlogPostCanonicalPath(post: BlogPost) {
  return post.canonicalPath ?? `/blog/${post.slug}`;
}

export function buildBlogPostingJsonLd(post: BlogPost) {
  const seoImage = getPostSeoImage(post);
  const canonicalPath = getBlogPostCanonicalPath(post);

  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.metaDescription ?? post.excerpt,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt ?? post.publishedAt,
    mainEntityOfPage: getAbsoluteUrl(canonicalPath),
    image: seoImage ? [getAbsoluteUrl(seoImage.src)] : undefined,
    author: {
      "@type": "Organization",
      name: "Test4Test",
      url: "https://test4test.io",
    },
    publisher: {
      "@type": "Organization",
      name: "Test4Test",
      url: "https://test4test.io",
      logo: {
        "@type": "ImageObject",
        url: getAbsoluteUrl("/brand/test4test-mark.svg"),
      },
    },
  };
}

export function getBlogIndexPageMetadata(posts = getPublishedBlogPosts()): PageMetadata {
  const firstPost = posts[0];

  return {
    title: "Blog",
    description: "Usability tips and tricks for every day founders.",
    canonicalPath: "/blog",
    image: firstPost?.previewImage?.src ?? firstPost?.coverImage?.src,
    imageAlt: firstPost?.previewImage?.alt ?? firstPost?.coverImage?.alt,
    type: "website",
  };
}

export function getBlogPostPageMetadata(post: BlogPost | null): PageMetadata {
  if (!post) {
    return {
      title: "Article not found",
      description: "The Test4Test article you are looking for could not be found.",
      noindex: true,
      type: "website",
    };
  }

  return {
    title: post.seoTitle ?? post.title,
    description: post.metaDescription ?? post.excerpt,
    canonicalPath: getBlogPostCanonicalPath(post),
    image: getPostSeoImage(post)?.src,
    imageAlt: getPostSeoImage(post)?.alt,
    jsonLd: buildBlogPostingJsonLd(post),
    noindex: post.noindex,
    type: "article",
  };
}
